/**
 * Carries the click through a `<meta http-equiv="refresh">` redirect. Chromium and Firefox report the redirect to the
 * Navigation API, where script-navigation.ts redoes it with the click; Safari doesn't. Safari and Chromium do re-read
 * the tag when its content changes and reschedule the redirect with the same delay, so the click is added to the URL
 * in the tag itself (Firefox keeps its first reading, and is covered by the Navigation API).
 *
 * It works while the page loads: refresh tags already in the document are decorated at once, and the ones the parser
 * (or a script) adds afterwards as they appear, until the page has loaded. A redirect's countdown only starts once the
 * page has loaded, so decorating it before then never changes when it happens. A refresh without a URL (a reload) is
 * left alone, and a failure here never stops the redirect.
 */
import { CarrySource, decorateHref } from "./decorate";

interface RefreshTarget {
  /** The delay as the page wrote it. */
  delay: string;
  url: string;
}

// `<delay>; url=<URL>` in the forms browsers accept: `;` or `,` after the delay, `url=` optional.
const REFRESH = /^\s*([\d.]+)\s*[;,]?\s*(?:url\s*=\s*)?(.*)$/i;

// A URL may be quoted, up to its closing quote.
const unquote = (text: string): string => {
  const quote = text.charAt(0);
  if (quote !== "'" && quote !== '"') return text.trim();
  const rest = text.slice(1);
  const end = rest.indexOf(quote);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
};

const refreshTarget = (content: string): RefreshTarget | null => {
  const match = REFRESH.exec(content);
  const url = match ? unquote(match[2]) : "";
  return match && url ? { delay: match[1], url } : null;
};

const isRefreshTag = (node: unknown): node is HTMLMetaElement => {
  const element = node as HTMLMetaElement;
  return (
    !!element &&
    /^meta$/i.test(element.nodeName) &&
    typeof element.getAttribute === "function" &&
    /^\s*refresh\s*$/i.test(element.getAttribute("http-equiv") || "")
  );
};

const decorateRefresh = (meta: HTMLMetaElement, win: Window, source: CarrySource): void => {
  try {
    const target = refreshTarget(meta.getAttribute("content") || "");
    const carry = target ? source() : null;
    if (!target || !carry) return;
    const page = win.location.href;
    const resolved = new URL(target.url, win.document.baseURI || page).href;
    const decorated = decorateHref(target.url, resolved, carry.ids, { ...carry.scope, pageUrl: page });
    if (decorated) meta.setAttribute("content", `${target.delay};url=${decorated}`);
  } catch {
    // never get in the way of the redirect
  }
};

// Watches for refresh tags added to the document until the page has loaded.
const watchUntilLoaded = (win: Window, consider: (node: unknown) => void): void => {
  const Observer = (win as Window & typeof globalThis).MutationObserver;
  if (typeof Observer !== "function") return;
  const observer = new Observer((records) => {
    records.forEach((record) => Array.prototype.forEach.call(record.addedNodes, consider));
  });
  observer.observe(win.document.documentElement, { childList: true, subtree: true });
  win.addEventListener("load", () => observer.disconnect());
};

export const followMetaRefresh = (win: Window, source: CarrySource): void => {
  try {
    if (win.document.readyState === "complete") return;
    const consider = (node: unknown) => {
      if (isRefreshTag(node)) decorateRefresh(node, win, source);
    };
    Array.prototype.forEach.call(win.document.getElementsByTagName("meta"), consider);
    watchUntilLoaded(win, consider);
  } catch {
    // never get in the way of the page loading
  }
};
