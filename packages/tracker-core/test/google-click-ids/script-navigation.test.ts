/**
 * Navigations a page starts from script (packages/tracker-core/src/google-click-ids/script-navigation.ts): window.open and, through
 * the Navigation API, location.href = … / location.assign / location.replace. A fake window records what was opened;
 * its Navigation API is a fake (test/support/fake-navigation.ts): navigate() starts a navigation, reports whether it was
 * cancelled, and `went` records where the page went, so a navigation redone with the click is seen going through.
 */
import { describe, expect, test } from "bun:test";

import { decorateScriptNavigations } from "../../src/google-click-ids/script-navigation";
import { fakeNavigation } from "../support/fake-navigation";

const G = "EAIaIQobChMItestGclid_1-2";
const MENU = "https://shop.store.example/menu";
const scope = { hostname: "www.landing.example", cookieDomain: "landing.example", carryInUrl: true };

const fakeWindow = ({ navigationApi = true } = {}) => {
  const page = fakeNavigation();
  const opened: unknown[][] = [];
  const win: any = {
    location: { href: "https://www.landing.example/deals", ...page.location },
    open: (...args: unknown[]) => {
      opened.push(args);
      return { name: "popup" };
    },
  };
  if (navigationApi) win.navigation = page.navigation;
  return { ...page, win, opened };
};

const install = (getIds: () => any = () => ({ gclid: G }), options = {}) => {
  const page = fakeWindow(options);
  // The carrier's source: the click (or null) and the rules, asked for when the page navigates.
  decorateScriptNavigations(page.win, () => {
    const ids = getIds();
    return ids ? { ids, scope } : null;
  });
  return page;
};

describe("window.open", () => {
  test("adds the click to a URL on another site, keeping the window name, the features and what open returns", () => {
    const page = install();
    expect(page.win.open("https://shop.store.example/menu", "_blank", "noopener")).toEqual({ name: "popup" });
    expect(page.opened).toEqual([[`https://shop.store.example/menu?gclid=${G}`, "_blank", "noopener"]]);
  });

  test("a path on this site gets it too and stays relative; a call without a URL or another scheme is left alone", () => {
    const page = install();
    page.win.open("/checkout");
    page.win.open();
    page.win.open("mailto:hello@landing.example");
    expect(page.opened).toEqual([[`/checkout?gclid=${G}`], [], ["mailto:hello@landing.example"]]);
  });

  test("a signed URL, or one that already carries a click ID, opens exactly as asked", () => {
    const page = install();
    page.win.open("https://files.example/r.pdf?X-Amz-Signature=abc");
    page.win.open(`https://shop.store.example/?gclid=${G}`);
    expect(page.opened).toEqual([
      ["https://files.example/r.pdf?X-Amz-Signature=abc"],
      [`https://shop.store.example/?gclid=${G}`],
    ]);
  });

  test("without a click, or when reading it fails, the popup still opens exactly as asked", () => {
    expect(install(() => null).win.open("https://shop.store.example/")).toEqual({ name: "popup" });
    const failing = install(() => {
      throw new Error("storage blocked");
    });
    failing.win.open("https://shop.store.example/");
    expect(failing.opened).toEqual([["https://shop.store.example/"]]);
  });
});

describe("navigations started by script (Navigation API)", () => {
  test("location.href = another site: the navigation is cancelled and redone with the click added", () => {
    const page = install();
    expect(page.navigate("https://shop.store.example/menu?x=1#top")).toBe(true);
    expect(page.went).toEqual([{ type: "push", url: `https://shop.store.example/menu?x=1&gclid=${G}#top` }]);
  });

  test("Safari marks a script navigation inside a click handler as user-initiated; with no element behind it, it's still carried", () => {
    const page = install();
    expect(page.navigate(MENU, { userInitiated: true, sourceElement: null })).toBe(true);
    expect(page.went).toEqual([{ type: "push", url: `${MENU}?gclid=${G}` }]);
  });

  test("a navigation a link or form element started is left to the link rules", () => {
    const page = install();
    expect(page.navigate(MENU, { userInitiated: true, sourceElement: { tagName: "A" } })).toBe(false);
    expect(page.navigate(MENU, { userInitiated: false, sourceElement: { tagName: "FORM" } })).toBe(false);
    expect(page.went.map((went) => went.url)).toEqual([MENU, MENU]);
  });

  test("location.replace(…) is redone as a replace", () => {
    const page = install();
    expect(page.navigate(MENU, { navigationType: "replace" })).toBe(true);
    expect(page.went).toEqual([{ type: "replace", url: `${MENU}?gclid=${G}` }]);
  });

  test.each([
    ["a link click, in a browser that doesn't say which element started it", { userInitiated: true }],
    ["a form post", { formData: {} }],
    ["a download", { downloadRequest: "report.pdf" }],
    ["back/forward", { navigationType: "traverse" }],
    ["a reload", { navigationType: "reload" }],
    ["a change within the page", { destination: { url: "https://www.landing.example/deals#faq", sameDocument: true } }],
    ["a hash change", { hashChange: true }],
    ["a navigation that can't be cancelled", { cancelable: false }],
    ["a navigation the page's own code already cancelled", { defaultPrevented: true }],
    ["a tel: link set from script", { destination: { url: "tel:+15555550123", sameDocument: false } }],
  ])("leaves %s alone", (_, overrides) => {
    const page = install();
    expect(page.navigate(MENU, overrides)).toBe(false);
    expect(JSON.stringify(page.went)).not.toContain("gclid");
  });

  test("a URL that already carries a click ID passes through, so the redone navigation isn't caught again", () => {
    const page = install();
    expect(page.navigate(`${MENU}?gclid=${G}`)).toBe(false);
  });

  test("if redoing the navigation fails, it goes ahead to the original URL rather than stopping", () => {
    const page = install();
    const tried: string[] = [];
    page.win.location.assign = (url: string) => {
      tried.push(url);
      if (tried.length === 1) throw new Error("blocked");
    };
    page.navigate(MENU);
    expect(tried).toEqual([`${MENU}?gclid=${G}`, MENU]);
  });

  test("without a click, or in a browser without the Navigation API, nothing changes", () => {
    const page = install(() => null);
    expect(page.navigate(MENU)).toBe(false);
    expect(() => install(undefined, { navigationApi: false })).not.toThrow();
  });
});
