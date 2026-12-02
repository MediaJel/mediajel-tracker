/**
 * A tag's Snowplow commands name its own tracker (packages/tracker-core/src/snowplow/tracker-commands.ts
 * and every module that sends through it). A bare command runs on every tracker on the page, which
 * is how two tags on one page came to send each other's page views and orders a second time.
 *
 * Checked against a fake `window.tracker` that records the commands it is given. That the SDKs then
 * run a suffixed command on the named tracker alone is checked for real, on both of them, in
 * apps/e2e/tests/multi-tag.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { commandsFor } from "../src/snowplow/tracker-commands";
import createV1Ecommerce from "../src/snowplow/v1/ecommerce";
import createV1Impressions from "../src/snowplow/v1/impressions";
import createV1Tracker from "../src/snowplow/v1/tracker";
import createV2Ecommerce from "../src/snowplow/v2/ecommerce";
import createV2Impressions from "../src/snowplow/v2/impressions";
import createV2Tracker from "../src/snowplow/v2/tracker";

const APP_ID = "0b5e1f0c-7d5e-4a0e-9f43-0c2f6f1f2a11";

let calls: unknown[][];

// A tracker function already on the page, as when an SDK is loaded: the tag's loader snippet leaves
// it alone, so the document it is handed is never touched.
beforeEach(() => {
  calls = [];
  (globalThis as any).window = { tracker: (...args: unknown[]) => void calls.push(args) };
  (globalThis as any).document = {};
});

afterEach(() => {
  delete (globalThis as any).window;
  delete (globalThis as any).document;
});

const commands = () => calls.map(([command]) => command);
const context = (overrides: object = {}): any => ({ appId: APP_ID, collector: "//collector.example", ...overrides });

const ORDER: any = {
  id: "order-1",
  total: 42.5,
  tax: 2.5,
  shipping: 0,
  city: "Denver",
  state: "CO",
  country: "US",
  currency: "USD",
  items: [
    { orderId: "order-1", sku: "A", name: "One", category: "c", unitPrice: 20, quantity: 1, currency: "USD" },
    { orderId: "order-1", sku: "B", name: "Two", category: "c", unitPrice: 20, quantity: 1, currency: "USD" },
  ],
};
const CART_ITEM: any = { sku: "A", name: "One", category: "c", unitPrice: 20, quantity: 1, currency: "USD" };

describe("commandsFor", () => {
  test("suffixes the command with the tracker's name and passes the arguments on", () => {
    commandsFor("app-1")("enableActivityTracking", 30, 10);

    expect(calls).toEqual([["enableActivityTracking:app-1", 30, 10]]);
  });

  test("two tags on one page address one tracker each", () => {
    commandsFor("app-1")("trackPageView");
    commandsFor("app-2")("trackPageView");

    expect(commands()).toEqual(["trackPageView:app-1", "trackPageView:app-2"]);
  });

  // The loader snippet's queue function is replaced by the SDK's once it has loaded.
  test("uses whatever window.tracker is at the time of the call", () => {
    const tracker = commandsFor("app-1");
    const later: unknown[][] = [];
    (globalThis as any).window.tracker = (...args: unknown[]) => void later.push(args);

    tracker("trackPageView");

    expect(calls).toEqual([]);
    expect(later).toEqual([["trackPageView:app-1"]]);
  });

  // Snowplow splits the suffix on ":" and ";", so such a name cannot be addressed. Sending the bare
  // command is what every tag did before; a suffix here would address a tracker that does not exist.
  test.each(["tenant:staging", "a;b"])("an appId it cannot address, %p, keeps the bare command", (appId) => {
    commandsFor(appId)("trackPageView");

    expect(commands()).toEqual(["trackPageView"]);
  });
});

describe.each([
  {
    version: "v1 (sp.js)",
    createTracker: createV1Tracker,
    createEcommerce: createV1Ecommerce,
    createImpressions: createV1Impressions,
  },
  {
    version: "v2 (cnna.js)",
    createTracker: createV2Tracker,
    createEcommerce: createV2Ecommerce,
    createImpressions: createV2Impressions,
  },
])("tracker $version", ({ createTracker, createEcommerce, createImpressions }) => {
  const named = (command: string) => `${command}:${APP_ID}`;
  /** Every command but the one that creates the tracker has to name it. */
  const allNamed = () =>
    commands().every((command) => command === "newTracker" || String(command).endsWith(`:${APP_ID}`));
  /** Starts a tag's tracker the way createSnowplowTracker does: build it, then initialize it. */
  const start = async (event?: string) => (await createTracker(context({ event }))).initialize(context({ event }));

  test("starting up creates the tracker under the appId and addresses everything else to it", async () => {
    await start();

    expect(calls[0].slice(0, 2)).toEqual(["newTracker", APP_ID]);
    expect(commands()).toContain(named("trackPageView"));
    expect(commands()).toContain(named("enableActivityTracking"));
    expect(commands()).toContain(named("enableFormTracking"));
    expect(commands()).toContain(named("enableLinkClickTracking"));
    expect(allNamed()).toBe(true);
  });

  test("an impression tag still leaves link-click tracking to its impression handler", async () => {
    await start("impression");

    expect(commands()).not.toContain(named("enableLinkClickTracking"));
    expect(allNamed()).toBe(true);
  });

  test("a transaction, its items and its send go to this tag's tracker", () => {
    createEcommerce(context()).trackTransaction(ORDER);

    expect(commands()).toEqual([named("addTrans"), named("addItem"), named("addItem"), named("trackTrans")]);
  });

  test("cart events go to this tag's tracker", () => {
    const ecommerce = createEcommerce(context());
    ecommerce.trackAddToCart(CART_ITEM);
    ecommerce.trackRemoveFromCart(CART_ITEM);

    expect(commands()).toEqual([named("trackAddToCart"), named("trackRemoveFromCart")]);
  });

  test("a sign-up and the tag's record of itself go to this tag's tracker", async () => {
    const tracker = await createTracker(context({ event: "signup" }));
    tracker.trackSignup({ uuid: "u-1" });
    tracker.record(context());

    expect(commands()).toEqual([named("trackSelfDescribingEvent"), named("trackSelfDescribingEvent")]);
  });

  test.each(["trackLiquidmImpression", "trackMantisImpression", "trackSimplifiImpression"] as const)(
    "%s sends its impression, and its link clicks, on this tag's tracker",
    (impression) => {
      createImpressions(context())[impression]({});

      expect(commands()).toEqual([named("trackSelfDescribingEvent"), named("enableLinkClickTracking")]);
    },
  );
});
