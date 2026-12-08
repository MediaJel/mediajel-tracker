/**
 * The Bing Ads extension (packages/tracker-core/src/snowplow/extensions/bing-ads.ts) with a fake window/document on
 * globalThis (bun has no DOM). It adds Bing's UET loader for the tag's `tagId` and wraps trackTransaction so every
 * purchase is also pushed to `window.uetq`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

import { isLoggingEnabled, setLoggingEnabled } from "../src/logger";
import withSnowplowBingAdsExtension from "../src/snowplow/extensions/bing-ads";

const fakePage = () => {
  const scripts: any[] = [];
  (globalThis as any).document = {
    head: { appendChild: (el: any) => scripts.push(el) },
    createElement: () => ({}),
  };
  (globalThis as any).window = {};
  return scripts;
};

afterEach(() => {
  delete (globalThis as any).window;
  delete (globalThis as any).document;
});

// The extension warns when it has no tag ID; keep that out of the test output.
const loggingWas = isLoggingEnabled();
beforeAll(() => setLoggingEnabled(false));
afterAll(() => setLoggingEnabled(loggingWas));

const fakeTracker = (context: Record<string, string>) => {
  const tracker: any = {
    context,
    initialize: () => undefined,
    record: () => undefined,
    trackSignup: () => undefined,
    ecommerce: {
      trackTransaction: () => undefined,
      trackAddToCart: () => undefined,
      trackRemoveFromCart: () => undefined,
    },
  };
  return tracker;
};

describe("withSnowplowBingAdsExtension", () => {
  // Reached by a tag that asks for the plugin and whose override disables `tagId` alone. The loader
  // would be added with `ti:undefined`, and bat.js requested for a tag Bing cannot identify.
  test("without a tag ID it returns the tracker untouched and adds no UET loader", () => {
    const scripts = fakePage();
    const tracker = fakeTracker({});
    const original = tracker.ecommerce.trackTransaction;

    expect(withSnowplowBingAdsExtension(tracker)).toBe(tracker);
    expect(scripts).toHaveLength(0);
    expect(tracker.ecommerce.trackTransaction).toBe(original);
    expect((globalThis as any).window.uetq).toBeUndefined();
  });

  test("with a tag ID it adds the UET loader for that ID and takes over trackTransaction", () => {
    const scripts = fakePage();
    const tracker = fakeTracker({ tagId: "187009645" });
    const original = tracker.ecommerce.trackTransaction;

    withSnowplowBingAdsExtension(tracker);

    expect(scripts).toHaveLength(1);
    expect(scripts[0].innerHTML).toContain("ti:187009645");
    expect(tracker.ecommerce.trackTransaction).not.toBe(original);
    expect((globalThis as any).window.uetq).toEqual([]);
  });
});
