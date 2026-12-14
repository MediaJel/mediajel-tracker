import { guard } from "@mediajel/tracker-core/utils/guard";
import { Source } from "@mediajel/assistant-core/recorder/source";
import { maskObject } from "@mediajel/assistant-core/session/masking";

/**
 * Embedded checkouts (Dutchie, Jane, payment iframes) report the purchase to the parent page
 * with postMessage — for those sites this IS the signal. Data is masked and truncated; the
 * integrations sandbox's own `{__mj: …}` control messages are noise and skipped.
 */
const isControl = (data: unknown): boolean =>
  Boolean(data) && typeof data === "object" && "__mj" in (data as Record<string, unknown>);

interface Reading {
  preview: string;
  payload: unknown;
}

const readText = (data: string): Reading => ({
  preview: data.slice(0, 200),
  payload: maskObject(data.length > 2_048 ? `${data.slice(0, 2_048)}…` : data),
});

/** A row's preview and masked payload; numbers, booleans and null carry no signal worth a row. */
const readMessage = (data: unknown): Reading | null => {
  if (typeof data === "string") return readText(data);
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  return { preview: Object.keys(record).slice(0, 5).join(", "), payload: maskObject(record) };
};

const scoreTextOf = (data: unknown): string =>
  (typeof data === "string" ? data : JSON.stringify(data ?? "")).slice(0, 1_000);

export const postMessageSource: Source = ({ emit }) => {
  const onMessage = guard((event: MessageEvent): void => {
    const data: unknown = event.data;
    if (isControl(data)) return;
    const reading = readMessage(data);
    if (!reading) return;
    emit(
      {
        kind: "message",
        origin: event.origin,
        data: reading.payload,
        summary: `message from ${event.origin || "the page"} (${reading.preview})`,
      },
      { scoreText: scoreTextOf(data) },
    );
  }, "postmessage-record");

  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
};
