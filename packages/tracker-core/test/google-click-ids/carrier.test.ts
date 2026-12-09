/**
 * The carrier (packages/tracker-core/src/google-click-ids/carrier.ts): one set of listeners for links, window.open and
 * script navigations that asks a swappable source what to add; and the click in the landing URL, which the carrier
 * carries from the moment the runtime chunk arrives until the runtime takes over. A fake window records what was
 * opened; its Navigation API is a fake (test/support/fake-navigation.ts) that records where the page went.
 */
import { describe, expect, test } from "bun:test";

import { installCarrier, landingCarry } from "../../src/google-click-ids/carrier";
import { fakeNavigation } from "../support/fake-navigation";

const G = "EAIaIQobChMItestGclid_1-2";
const OTHER = "EAIaIQobChMIotherClick_9";
const NOW = 1_800_000_000;
const STORE = "https://shop.store.example/menu";

interface PageOptions {
  url?: string;
  navigationUrl?: string;
  gpc?: boolean;
  dataLayer?: unknown[];
}

const fakeWindow = ({
  url = `https://lp.landing.example/?gclid=${G}`,
  navigationUrl,
  gpc = false,
  dataLayer = [],
}: PageOptions = {}) => {
  const page = fakeNavigation();
  const docListeners: Record<string, (event: any) => void> = {};
  const opened: unknown[] = [];
  const location = { href: url, hostname: new URL(url).hostname, ...page.location };
  const win: any = {
    location,
    navigator: { globalPrivacyControl: gpc },
    dataLayer,
    performance: { getEntriesByType: () => [{ name: navigationUrl || url }] },
    open: (target: unknown) => opened.push(target),
    navigation: page.navigation,
    addEventListener: () => undefined,
    document: {
      readyState: "complete",
      location,
      addEventListener: (type: string, fn: any) => (docListeners[type] = fn),
    },
  };
  const follow = (href: string): string => {
    const attrs: Record<string, string> = { href };
    const link = {
      tagName: "A",
      get href() {
        return attrs.href;
      },
      getAttribute: (name: string) => attrs[name] ?? null,
      setAttribute: (name: string, value: string) => (attrs[name] = value),
      hasAttribute: (name: string) => name in attrs,
      closest: () => null,
    };
    docListeners.click({ type: "click", target: link, composedPath: () => [link] });
    return attrs.href;
  };
  return { ...page, win, opened, follow };
};

const context = (extra: Record<string, string> = {}) => ({ appId: "lp-1", ...extra }) as any;
const scope = { hostname: "lp.landing.example", cookieDomain: null, carryInUrl: true };
const carrying = (gclid: string) => () => ({ ids: { gclid }, scope });

describe("installCarrier", () => {
  test("links, window.open and script navigations all carry what the source says", () => {
    const page = fakeWindow();
    installCarrier(page.win, carrying(G));
    expect(page.follow(STORE)).toBe(`${STORE}?gclid=${G}`);
    page.win.open(STORE);
    expect(page.opened).toEqual([`${STORE}?gclid=${G}`]);
    expect(page.navigate(STORE)).toBe(true);
    expect(page.went).toEqual([{ type: "push", url: `${STORE}?gclid=${G}` }]);
  });

  test("carry() swaps what every listener adds without installing them again; carry(null) stops them all", () => {
    const page = fakeWindow();
    const carrier = installCarrier(page.win, carrying(G));
    carrier.carry(carrying(OTHER));
    expect(page.follow(STORE)).toBe(`${STORE}?gclid=${OTHER}`);

    carrier.carry(null);
    expect(page.follow(STORE)).toBe(STORE);
    page.win.open(STORE);
    expect(page.opened).toEqual([STORE]);
    expect(page.navigate(STORE)).toBe(false);
  });
});

describe("landingCarry (what is carried before the runtime has started)", () => {
  test("the click in the landing URL, with only this hostname counting as the site", () => {
    const source = landingCarry(fakeWindow().win, context(), NOW);
    expect(source!()).toEqual({ ids: { gclid: G }, scope: { ...scope, onlyHosts: undefined } });
  });

  test("found in the URL the page was loaded with when an SPA has already rewritten the address bar", () => {
    const page = fakeWindow({
      url: "https://lp.landing.example/menu",
      navigationUrl: `https://lp.landing.example/?gbraid=${G}`,
    });
    expect(landingCarry(page.win, context(), NOW)!()!.ids).toEqual({ gbraid: G });
  });

  test("a landing URL without a click, or decorateLinks=false, has nothing to carry", () => {
    expect(landingCarry(fakeWindow({ url: "https://lp.landing.example/" }).win, context(), NOW)).toBeNull();
    expect(landingCarry(fakeWindow().win, context({ decorateLinks: "false" }), NOW)).toBeNull();
  });

  test("carryInUrl=false and linker mode come from the tag's settings", () => {
    const source = landingCarry(
      fakeWindow().win,
      context({ carryInUrl: "false", decorateLinks: "linker", crossDomainSites: "Store.example, menu.example" }),
      NOW,
    );
    expect(source!()!.scope).toEqual({ ...scope, carryInUrl: false, onlyHosts: ["store.example", "menu.example"] });
  });

  test("privacy is read each time it's asked: denied ad_storage carries nothing until consent is granted, GPC never", () => {
    const dataLayer: unknown[] = [["consent", "default", { ad_storage: "denied" }]];
    const source = landingCarry(fakeWindow({ dataLayer }).win, context(), NOW)!;
    expect(source()).toBeNull();
    dataLayer.push(["consent", "update", { ad_storage: "granted" }]);
    expect(source()!.ids).toEqual({ gclid: G });
    expect(landingCarry(fakeWindow({ gpc: true }).win, context(), NOW)!()).toBeNull();
  });
});
