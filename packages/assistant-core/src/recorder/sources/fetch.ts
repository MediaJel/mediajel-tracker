/* global RequestInfo, RequestInit */
/* ^ eslint no-undef: DOM lib types used in type positions; the shared config declares no TS-lib globals (same debt tracker-core carries). */
import { guard } from "@mediajel/tracker-core/utils/guard";
import { isOwnTraffic } from "@mediajel/assistant-core/recorder/classify";
import { CAPTURE_CAP, emitExchange } from "@mediajel/assistant-core/recorder/exchange";
import { Source, SourceHost } from "@mediajel/assistant-core/recorder/source";

/**
 * Watches `window.fetch` without consuming it (the snifferBridge contract: every wrapper
 * calls through). Modeled on tracker-core's fetch-source, hardened for a page we don't own:
 * accepts Request objects, reads bodies defensively, and re-wraps itself when the site
 * replaces `fetch` after us (a 1s watchdog — Sentry and GTM both do this).
 */

const TEXT_TYPES = /json|text|x-www-form-urlencoded/i;
const MAX_PARSE_BYTES = 1_000_000;

const bodyToText = async (body: unknown): Promise<string> => {
  if (body == null) return "";
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof FormData) {
    const pairs: string[] = [];
    body.forEach((value, key) => pairs.push(`${key}=${typeof value === "string" ? value : "[file]"}`));
    return pairs.join("&");
  }
  if (body instanceof Blob) return body.type.match(TEXT_TYPES) ? body.text() : `[blob ${body.size}b]`;
  return "[body]";
};

/** The request as the page made it: a `Request` object or a URL, and the method either way. */
interface Outgoing {
  request: Request | null;
  url: string;
  method: string;
}

const outgoing = (input: RequestInfo | URL, init?: RequestInit): Outgoing => {
  const request = input instanceof Request ? input : null;
  return {
    request,
    url: String(request ? request.url : input),
    method: (init?.method ?? request?.method ?? "GET").toUpperCase(),
  };
};

/** A `Request` object's own body — read from a clone, so the page's copy is never consumed. */
const ownBody = ({ request, method }: Outgoing): Promise<string> | string =>
  request && method !== "GET" ? request.clone().text() : "";

const readRequestBody = async (init: RequestInit | undefined, call: Outgoing): Promise<string> => {
  try {
    return await bodyToText(init?.body ?? (await ownBody(call)));
  } catch {
    return "[unreadable]";
  }
};

const readResponseBody = async (response: Response, resType: string): Promise<string> => {
  const length = Number(response.headers.get("content-length") ?? 0);
  const readable = TEXT_TYPES.test(resType) && length < MAX_PARSE_BYTES;
  if (!readable) return "";
  try {
    return (await response.clone().text()).slice(0, CAPTURE_CAP);
  } catch {
    return "[unreadable]";
  }
};

const requestType = (init: RequestInit | undefined, request: Request | null): string => {
  if (init?.headers) return new Headers(init.headers).get("content-type") ?? "";
  return request?.headers.get("content-type") ?? "";
};

interface Sent extends Outgoing {
  init?: RequestInit;
  reqBody: string;
  startedAt: number;
}

const recordResponse = async (host: SourceHost, sent: Sent, response: Response): Promise<void> => {
  const resType = response.headers.get("content-type") ?? "";
  const resBody = await readResponseBody(response, resType);
  emitExchange(host, {
    sub: "fetch",
    method: sent.method,
    url: sent.url,
    status: response.status,
    reqType: requestType(sent.init, sent.request),
    reqBody: sent.reqBody,
    resType,
    resBody,
    ms: Date.now() - sent.startedAt,
  });
};

export const fetchSource: Source = (host) => {
  let wrapped: typeof fetch | null = null;
  let disposed = false;

  const wrap = (base: typeof fetch): typeof fetch => {
    const wrapper = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const startedAt = Date.now();
      const call = outgoing(input, init);
      const reqBody = await readRequestBody(init, call);

      const response = await base.call(window, input as RequestInfo, init);

      if (!disposed && !isOwnTraffic(call.url)) {
        guard(() => recordResponse(host, { ...call, init, reqBody, startedAt }, response), "fetch-record")();
      }

      return response;
    };
    return wrapper as typeof fetch;
  };

  wrapped = wrap(window.fetch);
  window.fetch = wrapped;

  // The re-wrap watchdog: if the site swapped fetch after us, chain onto the new one. Chain,
  // never loop — the new fetch already calls whatever it wrapped (possibly ours).
  const watchdog = setInterval(
    guard(() => {
      if (disposed || window.fetch === wrapped) return;
      wrapped = wrap(window.fetch);
      window.fetch = wrapped;
    }, "fetch-rewrap"),
    1_000,
  );

  return () => {
    disposed = true;
    clearInterval(watchdog);
    // Unwrapping would break whoever chained onto us after; the wrapper stays but records
    // nothing once disposed. Same trade tracker-core makes.
  };
};
