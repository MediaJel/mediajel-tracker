import { Page } from "@playwright/test";

import { expect, fixtureUrl, test, TRACKER_VERSIONS } from "./fixtures";
import { named } from "../rig/micro";

/**
 * `disabledParams`: an override names parameters of the tag's own URL, and the tag runs without them
 * (packages/tracker-core/src/utils/resolve-overrides.ts). The page sets window.overrides before the
 * tag loads, as a client's page or the tag's app-ids file would (`?overrides=<json>` on the fixture).
 *
 * The tag under test asks for the Google Ads plugin, whose first act is to add Google's gtag.js to
 * the page. With the plugin's parameters disabled it must add nothing. That is an absence, so it is
 * paired with a control: the same tag with no override does ask for gtag.js. If the control stops
 * asking, the suite says so instead of quietly reporting that disabling still works.
 *
 * gtag.js is answered here with an empty script. What is asserted is that the tag asked for it.
 */

const GOOGLE_ADS = { plugin: "googleAds", conversionId: "AW-0000000000", conversionLabel: "e2e-label" };
const SETTLE_MS = 2_000;

/** The gtag.js URLs the page asks for, from here on. */
const googleTagRequests = async (page: Page): Promise<string[]> => {
  const requested: string[] = [];
  await page.route(/googletagmanager\.com/, (route) => {
    requested.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
  });
  return requested;
};

for (const version of TRACKER_VERSIONS) {
  test.describe(`disabledParams, tracker v${version}`, () => {
    test.afterEach(async ({ micro }) => {
      expect(await micro.bad()).toHaveLength(0);
    });

    test("the control: with no override, the Google Ads plugin asks for Google's tag", async ({ page, micro }) => {
      const requested = await googleTagRequests(page);
      await page.goto(fixtureUrl({ appId: "e2e-overrides-control", version, ...GOOGLE_ADS }));

      await micro.waitFor(named("page_view"), "a page view from the tag with its plugin on");
      await expect.poll(() => requested).toHaveLength(1);
      expect(requested[0]).toContain(`id=${GOOGLE_ADS.conversionId}`);
    });

    test("an override that disables the plugin's parameters leaves Google's tag unasked for", async ({
      page,
      micro,
    }) => {
      const appId = "e2e-overrides-disabled";
      const requested = await googleTagRequests(page);
      const overrides = JSON.stringify({ [appId]: { disabledParams: "plugin,conversionId,conversionLabel" } });
      await page.goto(fixtureUrl({ appId, version, ...GOOGLE_ADS, overrides }));
      await expect(page.locator("body")).toHaveAttribute("data-tag", "loaded");

      // The rest of the tag is untouched: its page view arrives under its own app id.
      const events = await micro.waitFor(named("page_view"), "a page view from the tag with its plugin disabled");
      expect(events.find((e) => e.event?.event_name === "page_view")?.event?.app_id).toBe(appId);

      // The plugin is applied as the tracker starts, so a request would be made by now. Give it time anyway.
      await micro.settle(SETTLE_MS);
      expect(requested).toHaveLength(0);
    });
  });
}
