import { TimelineEvent, TimelineEventOf } from "@mediajel/assistant-core/types";

/**
 * Plain-language readings of recorded events — what a site owner would say happened, not what
 * the browser API was called. Also pulls the facts a purchase or sign-up is made of (order id,
 * total, item count, email shape) out of whatever payload carried them, so the timeline and
 * the suggestion cards can show "Order T4821 · $84.00 · 2 items" instead of JSON.
 */

export interface EventFacts {
  orderId?: string;
  total?: string;
  items?: number;
  email?: string;
  eventName?: string;
}

export interface EventReading {
  /** One short line a layperson understands. */
  title: string;
  /** Supporting specifics, already formatted ("Order T4821 · $84.00 · 2 items"). */
  facts: EventFacts;
  /** True for rows that are usually noise (our own tracker, pre-recording replays). */
  background: boolean;
}

const ID_KEYS = /^(transaction_?id|order_?id|order_?number|orderid|checkout_?id|confirmation|reference|id)$/i;
const TOTAL_KEYS = /^(value|total|grand_?total|amount|order_?total|revenue|subtotal)$/i;
const ITEMS_KEYS = /^(items|products|line_?items|order_?items|cart_?items)$/i;
const EMAIL_KEYS = /email/i;
const PURCHASE_EVENT = /purchase|order|transaction|checkout_complete|conversion/i;

const money = (value: unknown): string | undefined => {
  const number = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
  if (!Number.isFinite(number)) return undefined;
  return number >= 1000 ? `$${number.toFixed(0)}` : `$${number.toFixed(2)}`;
};

/** Where the walk is: how deep, and whether this is the pass that may take a bare `id`. */
interface Visit {
  depth: number;
  allowBareId: boolean;
}

/** A named id key always counts; a bare `id` only on the second pass, and only near the top. */
const idAccepted = (key: string, text: string, visit: Visit): boolean => {
  if (text.length > 40) return false;
  return key.toLowerCase() !== "id" || (visit.allowBareId && visit.depth <= 1);
};

const noteEventName = (facts: EventFacts, key: string, entry: unknown): void => {
  if (facts.eventName === undefined && key === "event" && typeof entry === "string") facts.eventName = entry;
};

const noteOrderId = (facts: EventFacts, key: string, entry: unknown, visit: Visit): void => {
  if (facts.orderId !== undefined || !ID_KEYS.test(key)) return;
  if (typeof entry !== "string" && typeof entry !== "number") return;
  const text = String(entry);
  if (idAccepted(key, text, visit)) facts.orderId = text;
};

const noteTotal = (facts: EventFacts, key: string, entry: unknown): void => {
  if (facts.total !== undefined || !TOTAL_KEYS.test(key)) return;
  const formatted = money(entry);
  if (formatted) facts.total = formatted;
};

const noteItems = (facts: EventFacts, key: string, entry: unknown): void => {
  if (facts.items === undefined && ITEMS_KEYS.test(key) && Array.isArray(entry)) facts.items = entry.length;
};

const noteEmail = (facts: EventFacts, key: string, entry: unknown): void => {
  if (facts.email === undefined && EMAIL_KEYS.test(key) && typeof entry === "string" && entry.includes("@")) {
    facts.email = entry;
  }
};

/** Each fact is taken from the first key that carries it; later keys never overwrite it. */
const NOTES: ReadonlyArray<(facts: EventFacts, key: string, entry: unknown, visit: Visit) => void> = [
  noteEventName,
  noteOrderId,
  noteTotal,
  noteItems,
  noteEmail,
];

const walkEntries = (value: Record<string, unknown>, facts: EventFacts, visit: Visit): void => {
  for (const [key, entry] of Object.entries(value)) {
    for (const note of NOTES) note(facts, key, entry, visit);
    walk(entry, visit.depth + 1, facts, visit.allowBareId);
  }
};

const walk = (value: unknown, depth: number, facts: EventFacts, allowBareId: boolean): void => {
  if (depth > 4 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const entry of value.slice(0, 20)) walk(entry, depth + 1, facts, allowBareId);
    return;
  }
  walkEntries(value as Record<string, unknown>, facts, { depth, allowBareId });
};

/**
 * Depth-limited walk for the facts. Named id keys (order_id, transaction_id…) win over a bare
 * `id`, which is only accepted on a second pass when nothing better was found.
 */
export const extractFacts = (value: unknown, depth = 0, facts: EventFacts = {}): EventFacts => {
  walk(value, depth, facts, false);
  if (facts.orderId === undefined) walk(value, depth, facts, true);
  return facts;
};

const parseBody = (body: string): unknown => {
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
};

const pathOf = (url: string): string => {
  try {
    const parsed = new URL(url, typeof location === "undefined" ? "https://page.invalid/" : location.href);
    return parsed.pathname + (parsed.search.length > 1 && parsed.search.length < 40 ? parsed.search : "");
  } catch {
    return url;
  }
};

export const factsLine = (facts: EventFacts): string =>
  [
    facts.orderId ? `Order ${facts.orderId}` : null,
    facts.total ?? null,
    facts.items !== undefined ? `${facts.items} item${facts.items === 1 ? "" : "s"}` : null,
    facts.email ?? null,
  ]
    .filter(Boolean)
    .join(" · ");

type Kind = TimelineEvent["kind"];

/** A reading with nothing to extract — most kinds are a title and whether it is background noise. */
const plain = (title: string, background = false): EventReading => ({ title, facts: {}, background });

const statusNote = (status: number): string => {
  if (status >= 400) return ` — failed (${status})`;
  return status > 0 ? ` (${status})` : "";
};

const describeNetwork = (event: TimelineEventOf<"network">): EventReading => {
  if (event.category === "tracker") return plain(event.summary.replace(/^tracker sent/, "The MediaJel tag sent"), true);
  const facts = extractFacts(parseBody(event.resBody));
  extractFacts(parseBody(event.reqBody), 0, facts);
  const verb = event.method === "GET" ? "Loaded" : "Sent";
  return { title: `${verb} ${pathOf(event.url)}${statusNote(event.status)}`, facts, background: false };
};

const dataLayerTitle = (name: string | undefined, layer: string): string => {
  if (!name) return `Data pushed to ${layer}`;
  return PURCHASE_EVENT.test(name) ? `“${name}” event on the data layer` : `Data layer event “${name}”`;
};

const describeDataLayer = (event: TimelineEventOf<"datalayer">): EventReading => {
  const facts = extractFacts(event.data);
  return { title: dataLayerTitle(facts.eventName, event.layer), facts, background: !!event.replayed };
};

const describeForm = (event: TimelineEventOf<"form">): EventReading => {
  const facts: EventFacts = {};
  const email = event.fields.find((field) => /email/i.test(field.name))?.value;
  if (email) facts.email = email;
  const count = event.fields.length;
  return { title: `Submitted a form (${count} field${count === 1 ? "" : "s"})`, facts, background: false };
};

const describeDom = (event: TimelineEventOf<"dom">): EventReading => {
  const first = event.items[0]?.text ?? "";
  return plain(`The page showed “${first.slice(0, 70)}${first.length > 70 ? "…" : ""}”`);
};

const describeMessage = (event: TimelineEventOf<"message">): EventReading => ({
  title: `Message from ${event.origin || "an embedded frame"}`,
  facts: extractFacts(event.data),
  background: false,
});

const DESCRIBERS: { [K in Kind]: (event: TimelineEventOf<K>) => EventReading } = {
  network: describeNetwork,
  datalayer: describeDataLayer,
  form: describeForm,
  click: (event) => plain(event.text ? `Clicked “${event.text}”` : `Clicked ${event.tag.toLowerCase()}`),
  nav: (event) => plain(`Went to ${pathOf(event.to)}`),
  page: (event) => plain(`Page: ${pathOf(event.summary.replace(/^page /, ""))}`, true),
  dom: describeDom,
  storage: (event) => plain(`Saved “${event.key}” to ${event.area === "local" ? "local" : "session"} storage`, true),
  message: describeMessage,
  platform: (event) => plain(event.detected ? `Built on ${event.detected}` : "Platform not recognised", true),
};

export const describeEvent = (event: TimelineEvent): EventReading => {
  // A kind this build does not know (a recording from a newer recorder) still gets its own summary.
  if (!Object.prototype.hasOwnProperty.call(DESCRIBERS, event.kind)) return plain(event.summary);
  return (DESCRIBERS[event.kind] as (event: TimelineEvent) => EventReading)(event);
};
