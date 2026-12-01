import { expect, fixtureUrl, test } from "./fixtures";
import { GoodEvent } from "../rig/micro";

/**
 * A client page can carry more than one MediaJel tag: the same index.js twice, with different
 * appIds. Each copy has to boot and send its own page view.
 *
 * A build without scope hoisting does not do that. Its second copy finds the entry module already
 * in the page-wide parcelRequire cache the first copy filled, returns it from there, and never runs
 * (parcel-bundler/parcel#5788), so the second appId goes dark with nothing in the console. The live
 * tag is scope-hoisted and boots every copy; this is what keeps a build from quietly losing that.
 *
 * Tracker v2 like the other specs: the rig's collector carries a scheme, which v1's sp.js prefixes
 * again. Which copies boot is decided by the bundle's runtime, before either SDK is involved.
 */

const FIRST = "e2e-multi-a";
const SECOND = "e2e-multi-b";

const pageViewFrom = (appId: string) => (events: GoodEvent[]) =>
  events.some((e) => e.event?.event_name === "page_view" && e.event?.app_id === appId);

test("two tags on one page each send their own page view", async ({ page, micro }) => {
  await page.goto(fixtureUrl({ appId: FIRST, alsoAppId: SECOND, version: "2" }));
  await expect(page.locator("body")).toHaveAttribute("data-tag", "loaded");

  await micro.waitFor(
    (events) => pageViewFrom(FIRST)(events) && pageViewFrom(SECOND)(events),
    `a page view from each of ${FIRST} and ${SECOND}`,
  );

  expect(await micro.bad()).toHaveLength(0);
  expect(await micro.consistent()).toBe(true);
});
