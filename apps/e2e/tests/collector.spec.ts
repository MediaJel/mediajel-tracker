import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, fixtureUrl, test, TRACKER_VERSIONS } from "./fixtures";
import { named } from "../rig/micro";
import { RIG_COLLECTOR } from "../playwright.config";

/**
 * The regression this whole suite exists for.
 *
 * `get-context.ts` resolves `collector: process.env.MJ_PRODUCTION_COLLECTOR_URL || ""`
 * (MJ_STAGING_COLLECTOR_URL for a tag loaded with `test`). Parcel inlines that at
 * build time, so when turbo's strict env mode dropped the collector in CI (fixed in b8b29f56), the
 * tag shipped with an empty collector: it loaded, threw nothing, logged nothing unusual, and posted
 * every event into the void. Staging ran that way until somebody noticed events had stopped.
 *
 * Two assertions, because they fail for different reasons and a build can pass one and fail the
 * other: the value survived the BUILD (it is in the bundle), and the value survived into a REQUEST
 * (events arrive). The first localises the bug to turbo/Parcel; the second catches anything that
 * mangles the URL between the bundle and the wire.
 *
 * The rig serves the page and the collector on ONE origin, and that does NOT make this vacuous — a
 * reasonable worry, since an empty endpoint could in principle resolve relative to the page and land
 * right back on the rig. Measured: Snowplow treats the empty string as the HOST, builds
 * `http://analytics/track`, and the request dies with ERR_NAME_NOT_RESOLVED. Nothing reaches Micro.
 * If a future SDK changes that, the static assertion below still fails, which is why there are two.
 *
 * These run with NO window.overrides. Every other spec may point the collector wherever it likes;
 * this one must read what the build baked in, or it is not testing the bug.
 *
 * Delivery is checked on both tracker versions, because they build the URL differently: version 1
 * puts the page's protocol in front of the collector, so a collector written with a scheme reaches
 * version 2 tags only. The rig's collector is protocol-relative, as production's are.
 */

const TAG_BUNDLE = fileURLToPath(new URL("../../tracker/dist/index.js", import.meta.url));

test.describe("the collector the build baked in", () => {
  test("the bundle carries the configured collector, not an empty one", () => {
    const bundle = readFileSync(TAG_BUNDLE, "utf8");

    // The quoted literal, so a build given http://localhost:… (which contains this text too, and
    // which version 1 tags cannot post to) does not pass for the protocol-relative one.
    expect(
      bundle.includes(JSON.stringify(RIG_COLLECTOR)),
      `The tag at ${TAG_BUNDLE} was not built with the collector ${RIG_COLLECTOR}.\n` +
        `Build it with that collector first:  MJ_PRODUCTION_COLLECTOR_URL=${RIG_COLLECTOR} MJ_STAGING_COLLECTOR_URL=${RIG_COLLECTOR} bun x turbo run build --filter=mediajel-tracker`,
    ).toBe(true);

    // The shapes an unset collector leaves behind. `|| ""` means the tag still builds and still
    // runs — it just has nowhere to send anything, which is why this is a grep and not a crash.
    expect(bundle).not.toContain('collector:""');
    expect(bundle).not.toContain("collector:undefined");
    expect(bundle).not.toContain('collector:"undefined"');
  });

  for (const version of TRACKER_VERSIONS) {
    test(`a page with no overrides delivers its page view to that collector (tracker v${version})`, async ({
      page,
      micro,
    }) => {
      await page.goto(fixtureUrl({ appId: "e2e-baked-collector", version }));
      await expect(page.locator("body")).toHaveAttribute("data-tag", "loaded");

      const events = await micro.waitFor(named("page_view"), "a page view from the baked-in collector");

      expect(events.some((e) => e.event?.app_id === "e2e-baked-collector")).toBe(true);
      expect(await micro.bad()).toHaveLength(0);
    });
  }
});
