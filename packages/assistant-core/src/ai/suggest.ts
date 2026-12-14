import { EventFacts, EventReading, describeEvent, factsLine } from "@mediajel/assistant-core/recorder/describe";
import { TimelineEvent, TimelineEventOf, WidgetGoal, WidgetSession } from "@mediajel/assistant-core/types";

/**
 * The widget's own first guess at "which moment was the purchase / sign-up" — local, instant,
 * free. The operator approves it (it becomes the pinned evidence) or rejects it and points
 * at the moment themselves. Whatever they choose, the model still judges the whole recording
 * at generation time; this only decides what is shown first.
 */

export interface Candidate {
  event: TimelineEvent;
  /** Why this looked like the one, in plain words. */
  reason: string;
  /** "Order T4821 · $84.00 · 2 items" */
  facts: string;
}

const PURCHASE_WORDS = /purchase|order|transaction|checkout|payment|receipt|confirm/i;
const SIGNUP_WORDS = /sign[- ]?up|subscribe|register|newsletter|lead|contact/i;

/**
 * The path of a recorded URL, for a one-line reason the operator reads. Recorded URLs are
 * normally absolute; a relative one resolves against a placeholder rather than `location`,
 * because this also runs in the panel, where `location` is the extension's own page.
 */
const pathOf = (url: string): string => {
  try {
    return new URL(url, "https://page.invalid/").pathname;
  } catch {
    return url;
  }
};

/** What a reason is judged against: the event's plain reading, the goal, and the goal's words. */
interface Judging {
  reading: EventReading;
  goal: WidgetGoal;
  words: RegExp;
}

type Reasoner<K extends TimelineEvent["kind"]> = (event: TimelineEventOf<K>, judging: Judging) => string | null;

const carriesOrder = (facts: EventFacts): boolean => Boolean(facts.orderId || facts.total);

const dataLayerReason: Reasoner<"datalayer"> = (_event, { reading, goal, words }) => {
  const name = reading.facts.eventName ?? "";
  if (words.test(name))
    return `A “${name}” event was pushed to the data layer — the most reliable signal a site can give.`;
  if (goal === "transaction" && carriesOrder(reading.facts)) return "A data layer push carrying an order id or total.";
  return null;
};

const mentions = (words: RegExp, event: TimelineEventOf<"network">): boolean =>
  words.test(event.url) || words.test(event.reqBody) || words.test(event.resBody);

const networkReason: Reasoner<"network"> = (event, { reading, goal, words }) => {
  if (event.category !== "page") return null;
  if (goal === "transaction" && carriesOrder(reading.facts)) {
    return `The site's own server confirmed it: ${event.method} ${pathOf(event.url)} returned an order.`;
  }
  if (event.method === "GET" || !mentions(words, event)) return null;
  return `A ${event.method} request whose name and contents say ${goal === "transaction" ? "checkout" : "sign-up"}.`;
};

/** Only the kinds a tag can hook have a reason; every other kind is never a candidate. */
const REASONS: { [K in TimelineEvent["kind"]]?: Reasoner<K> } = {
  datalayer: dataLayerReason,
  network: networkReason,
  form: (_event, { reading, goal }) =>
    goal === "signup" && reading.facts.email ? "A form with an email address was submitted." : null,
  message: (_event, { reading }) =>
    carriesOrder(reading.facts) ? "An embedded checkout reported an order to the page." : null,
  dom: (event) => (event.score >= 5 ? "The page showed a confirmation message." : null),
};

const reasonFor = (event: TimelineEvent, goal: WidgetGoal): string | null => {
  const reading = describeEvent(event);
  if (reading.background || !Object.prototype.hasOwnProperty.call(REASONS, event.kind)) return null;
  const reason = REASONS[event.kind] as Reasoner<TimelineEvent["kind"]>;
  return reason(event, { reading, goal, words: goal === "transaction" ? PURCHASE_WORDS : SIGNUP_WORDS });
};

/**
 * What a tag can hook most reliably, per goal: a purchase is best caught from the data layer
 * or the server's own response; a sign-up from the form the customer filled in (the shipped
 * sign-up tags all hook the form or its button — POST bodies vary from site to site).
 */
const KIND_PRIORITY: Record<WidgetGoal, Partial<Record<TimelineEvent["kind"], number>>> = {
  transaction: { datalayer: 4, network: 3, message: 3, form: 2, dom: 1 },
  signup: { form: 4, datalayer: 3, network: 2, message: 2, dom: 1 },
};

export const suggestCandidates = (session: WidgetSession, limit = 3): Candidate[] => {
  const priority = KIND_PRIORITY[session.goal];
  const scored = session.timeline
    .map((event) => ({ event, reason: reasonFor(event, session.goal) }))
    .filter((entry): entry is { event: TimelineEvent; reason: string } => entry.reason !== null)
    .sort(
      (a, b) =>
        (priority[b.event.kind] ?? 0) - (priority[a.event.kind] ?? 0) ||
        b.event.score - a.event.score ||
        a.event.t - b.event.t,
    );

  // One per kind: a dataLayer push AND the network call that caused it are the same purchase.
  const seenKinds = new Set<string>();
  const picked: Candidate[] = [];
  for (const entry of scored) {
    if (seenKinds.has(entry.event.kind)) continue;
    seenKinds.add(entry.event.kind);
    picked.push({ event: entry.event, reason: entry.reason, facts: factsLine(describeEvent(entry.event).facts) });
    if (picked.length >= limit) break;
  }
  return picked;
};
