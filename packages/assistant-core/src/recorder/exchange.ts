import { categorize, peekTrackerEvent } from "@mediajel/assistant-core/recorder/classify";
import { SourceHost } from "@mediajel/assistant-core/recorder/source";
import { maskText } from "@mediajel/assistant-core/session/masking";

/**
 * One request and its response as the network row both network sources (fetch, XHR) record:
 * classified, masked, clamped and flushed the same way whichever API the page used.
 */

/** Sources keep their own capture inside the store's clamp so megabyte bodies never transit. */
export const CAPTURE_CAP = 4_096;

export interface Exchange {
  sub: "fetch" | "xhr";
  method: string;
  url: string;
  status: number;
  reqType: string;
  /** The whole body as read; it is clamped and masked here, after scoring sees all of it. */
  reqBody: string;
  resType: string;
  resBody: string;
  ms: number;
}

const summaryOf = (category: string, { method, url, status, reqBody }: Exchange): string => {
  if (category !== "tracker") return `${method} ${url} → ${status}`;
  return `tracker sent ${peekTrackerEvent(`${url} ${reqBody}`) ?? "an event"}`;
};

export const emitExchange = ({ page, emit }: Pick<SourceHost, "page" | "emit">, exchange: Exchange): void => {
  const category = categorize(exchange.url, page.tag);
  emit(
    {
      kind: "network",
      sub: exchange.sub,
      method: exchange.method,
      url: exchange.url,
      status: exchange.status,
      reqType: exchange.reqType,
      reqBody: maskText(exchange.reqBody.slice(0, CAPTURE_CAP)),
      resType: exchange.resType,
      resBody: maskText(exchange.resBody.slice(0, CAPTURE_CAP)),
      ms: exchange.ms,
      category,
      summary: summaryOf(category, exchange),
    },
    { flush: true, scoreText: `${exchange.url} ${exchange.reqBody} ${exchange.resBody}` },
  );
};
