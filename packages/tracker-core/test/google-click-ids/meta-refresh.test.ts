/**
 * Meta refresh redirects (packages/tracker-core/src/google-click-ids/meta-refresh.ts): the click is added to the URL in
 * the refresh tag itself while the page loads, because Safari doesn't report the redirect to the Navigation API. Fake
 * refresh tags and a fake MutationObserver stand in for the DOM.
 */
import { describe, expect, test } from "bun:test";

import { followMetaRefresh } from "../../src/google-click-ids/meta-refresh";

const G = "EAIaIQobChMItestGclid_1-2";
const PAGE = `https://lp.landing.example/?gclid=${G}`;

const tag = (content: string | null, httpEquiv: string | null = "refresh") => {
  const attrs: Record<string, string> = {};
  if (httpEquiv !== null) attrs["http-equiv"] = httpEquiv;
  if (content !== null) attrs.content = content;
  return {
    nodeName: "META",
    getAttribute: (name: string) => attrs[name] ?? null,
    setAttribute: (name: string, value: string) => (attrs[name] = value),
  };
};

const fakePage = (metas: ReturnType<typeof tag>[] = [], readyState = "loading") => {
  const winListeners: Record<string, () => void> = {};
  let onMutations: ((records: unknown[]) => void) | null = null;
  let observing = false;
  const win: any = {
    location: { href: PAGE },
    addEventListener: (type: string, fn: () => void) => (winListeners[type] = fn),
    MutationObserver: class {
      constructor(callback: (records: unknown[]) => void) {
        onMutations = callback;
      }
      observe() {
        observing = true;
      }
      disconnect() {
        observing = false;
      }
    },
    document: {
      readyState,
      baseURI: PAGE,
      documentElement: {},
      getElementsByTagName: (name: string) => (name === "meta" ? metas : []),
    },
  };
  // The parser (or a script) adds a node to the document.
  const add = (node: unknown) => {
    if (onMutations && observing) onMutations([{ addedNodes: [node] }]);
  };
  return { win, winListeners, add };
};

const carrying =
  (ids: Record<string, string> | null = { gclid: G }) =>
  () =>
    ids ? { ids, scope: { hostname: "lp.landing.example", cookieDomain: null, carryInUrl: true } } : null;

const contentAfter = (content: string | null, httpEquiv?: string | null, source = carrying()) => {
  const meta = tag(content, httpEquiv);
  followMetaRefresh(fakePage([meta]).win, source);
  return meta.getAttribute("content");
};

describe("followMetaRefresh", () => {
  test.each([
    ["0;url=https://shop.store.example/menu", `0;url=https://shop.store.example/menu?gclid=${G}`],
    ["5; URL=https://shop.store.example/menu?x=1", `5;url=https://shop.store.example/menu?x=1&gclid=${G}`],
    ["0, https://shop.store.example/a", `0;url=https://shop.store.example/a?gclid=${G}`],
    ["0; url='https://shop.store.example/b#top'", `0;url=https://shop.store.example/b?gclid=${G}#top`],
    ["3;https://shop.store.example/c", `3;url=https://shop.store.example/c?gclid=${G}`],
    ["0;url=/menu", `0;url=/menu?gclid=${G}`],
  ])("a refresh tag already on the page, %s, gets the click in its URL with its delay kept", (content, expected) => {
    expect(contentAfter(content)).toBe(expected);
  });

  test.each([
    ["a refresh that only reloads the page", "30", "refresh"],
    ["another http-equiv", "text/html; charset=utf-8", "content-type"],
    [
      "a URL that already carries a click ID",
      "0;url=https://shop.store.example/?gclid=EAIaIQobChMIotherClick_9",
      "refresh",
    ],
    ["a signed URL", "0;url=https://files.example/r.pdf?X-Amz-Signature=abc", "refresh"],
  ])("leaves %s alone", (_, content, httpEquiv) => {
    expect(contentAfter(content, httpEquiv)).toBe(content);
  });

  test("without a click to carry (none, or privacy says no), the tag is left alone", () => {
    expect(contentAfter("0;url=https://shop.store.example/", "refresh", carrying(null))).toBe(
      "0;url=https://shop.store.example/",
    );
  });

  test("a refresh tag added while the page loads is decorated as it appears; once the page has loaded it isn't watched", () => {
    const page = fakePage();
    followMetaRefresh(page.win, carrying());
    const early = tag("0;url=https://shop.store.example/");
    page.add(early);
    expect(early.getAttribute("content")).toBe(`0;url=https://shop.store.example/?gclid=${G}`);

    page.winListeners.load();
    const late = tag("0;url=https://shop.store.example/");
    page.add(late);
    expect(late.getAttribute("content")).toBe("0;url=https://shop.store.example/");
  });

  test("on a page that has already loaded nothing changes: the redirect's countdown has started", () => {
    const meta = tag("5;url=https://shop.store.example/");
    followMetaRefresh(fakePage([meta], "complete").win, carrying());
    expect(meta.getAttribute("content")).toBe("5;url=https://shop.store.example/");
  });

  test("a failure while reading the click never escapes into the page", () => {
    const meta = tag("0;url=https://shop.store.example/");
    const failing = () => {
      throw new Error("storage blocked");
    };
    expect(() => followMetaRefresh(fakePage([meta]).win, failing)).not.toThrow();
    expect(meta.getAttribute("content")).toBe("0;url=https://shop.store.example/");
  });
});
