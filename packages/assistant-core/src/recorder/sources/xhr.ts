/* global XMLHttpRequestBodyInit */
/* ^ eslint no-undef: DOM lib types used in type positions; the shared config declares no TS-lib globals (same debt tracker-core carries). */
import { guard } from "@mediajel/tracker-core/utils/guard";
import { formatXhrPayload } from "@mediajel/tracker-core/sources/xhr-request-source";
import { isOwnTraffic } from "@mediajel/assistant-core/recorder/classify";
import { Exchange, emitExchange } from "@mediajel/assistant-core/recorder/exchange";
import { Source, SourceHost } from "@mediajel/assistant-core/recorder/source";

/**
 * One prototype patch for both halves of an XHR: `open` remembers method/url on the instance,
 * `send` remembers the body and listens for `load`. tracker-core splits these across two
 * sources; the recorder wants them joined so a row can say "POST /checkout → 200" in one line.
 */

interface TaggedXhr extends XMLHttpRequest {
  __mjMethod?: string;
  __mjUrl?: string;
  __mjStartedAt?: number;
}

type XhrBody = Document | XMLHttpRequestBodyInit | null | undefined;

const requestText = (body: XhrBody): string => {
  if (body == null) return "";
  const formatted = formatXhrPayload(body);
  return typeof formatted === "string" ? formatted : (JSON.stringify(formatted) ?? "");
};

/**
 * The response as text, per `responseType`. The others ("arraybuffer", "blob", "document") have
 * none to give — and `responseText` throws for them.
 */
const RESPONSE_TEXT: Partial<Record<string, (xhr: XMLHttpRequest) => string>> = {
  "": (xhr) => xhr.responseText,
  text: (xhr) => xhr.responseText,
  json: (xhr) => JSON.stringify(xhr.response) ?? "",
};

const responseText = (xhr: XMLHttpRequest): string => {
  try {
    return RESPONSE_TEXT[xhr.responseType]?.(xhr) ?? "";
  } catch {
    return "[unreadable]";
  }
};

/** What `open` and `send` remembered on the instance, with the defaults a row needs. */
const remembered = (xhr: TaggedXhr): Pick<Exchange, "method" | "ms"> => ({
  method: xhr.__mjMethod ?? "GET",
  ms: Date.now() - (xhr.__mjStartedAt ?? Date.now()),
});

const record = (xhr: TaggedXhr, body: XhrBody, host: SourceHost): void => {
  const url = xhr.__mjUrl ?? "";
  if (isOwnTraffic(url)) return;
  emitExchange(host, {
    sub: "xhr",
    ...remembered(xhr),
    url,
    status: xhr.status,
    reqType: "",
    reqBody: requestText(body),
    resType: xhr.getResponseHeader("content-type") ?? "",
    resBody: responseText(xhr),
  });
};

export const xhrSource: Source = (host) => {
  const proto = XMLHttpRequest.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  let disposed = false;

  proto.open = function (this: TaggedXhr, method: string, url: string | URL, ...rest: unknown[]) {
    this.__mjMethod = String(method).toUpperCase();
    this.__mjUrl = String(url);

    return (originalOpen as any).call(this, method, url, ...rest);
  };

  proto.send = function (this: TaggedXhr, body?: Document | XMLHttpRequestBodyInit | null) {
    this.__mjStartedAt = Date.now();
    this.addEventListener(
      "load",
      guard(() => {
        if (!disposed) record(this, body, host);
      }, "xhr-record"),
    );
    return originalSend.call(this, body as Document | XMLHttpRequestBodyInit | null);
  };

  return () => {
    disposed = true;
    proto.open = originalOpen;
    proto.send = originalSend;
  };
};
