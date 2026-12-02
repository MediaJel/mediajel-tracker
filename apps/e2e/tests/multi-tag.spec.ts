import { Page } from "@playwright/test";

import { expect, fixtureUrl, test, TRACKER_VERSIONS } from "./fixtures";
import { GoodEvent, Micro } from "../rig/micro";

/**
 * A client page can carry more than one MediaJel tag: the same index.js twice, with different
 * appIds. Each tag has to send each of its signals once — not zero times, and not twice.
 *
 * Zero is what a build without scope hoisting does: its second copy finds the entry module already
 * in the page-wide parcelRequire cache, returns it from there and never runs
 * (parcel-bundler/parcel#5788).
 *
 * Twice is what a tag does when it sends Snowplow a bare command. `trackPageView` with no tracker
 * named runs on every tracker on the page, so the second tag to start also made the first tag's
 * tracker send again, and an order a data source found was recorded twice under each. Each tag now
 * names its own tracker (`trackPageView:<appId>`), and what the page reports through
 * window.trackTrans and its siblings is handed to every appId once.
 *
 * The counts are read after a pause, because a duplicate arrives a moment after the event it copies.
 */

const FIRST = "e2e-multi-a";
const SECOND = "e2e-multi-b";
const TAGS = [FIRST, SECOND];
const ONCE_EACH = { [FIRST]: 1, [SECOND]: 1 };
const SETTLE_MS = 2_000;

const ORDER = {
  id: "E2E-2002",
  total: 88.5,
  tax: 6.5,
  shipping: 0,
  currency: "USD",
  city: "Denver",
  state: "CO",
  country: "USA",
  items: [
    { orderId: "E2E-2002", sku: "NET-1", name: "CBD Tincture", category: "wellness", unitPrice: 41, quantity: 2 },
  ],
};
const CART_ITEM = {
  sku: "NET-1",
  name: "CBD Tincture",
  category: "wellness",
  unitPrice: 41,
  quantity: 1,
  currency: "USD",
};
const SIGNUP = { uuid: "e2e-multi-signup", emailAddress: "someone@example.com", city: "Denver", state: "CO" };

type PageApi = {
  trackTrans: (order: unknown) => void;
  trackSignUp: (signup: unknown) => void;
  addToCart: (item: unknown) => void;
  removeFromCart: (item: unknown) => void;
  registerThirdPartyTags: (tags: unknown) => void;
};

/** How many events called `name` each tag sent. */
const perTag = (events: GoodEvent[], name: string) =>
  Object.fromEntries(
    TAGS.map((appId) => [
      appId,
      events.filter((e) => e.event?.app_id === appId && e.event?.event_name === name).length,
    ]),
  );

/** Everything Micro holds once both tags have sent `name`, and a pause has let any duplicate land. */
const afterBothSent = async (micro: Micro, name: string): Promise<GoodEvent[]> => {
  await micro.waitFor((events) => TAGS.every((appId) => perTag(events, name)[appId] > 0), `a ${name} from each tag`);
  return micro.settle(SETTLE_MS);
};

/** A page carrying both tags, once each of them is up: its page view has arrived. */
const openWithBothTags = async (page: Page, micro: Micro, params: Record<string, string>): Promise<GoodEvent[]> => {
  await page.goto(fixtureUrl({ appId: FIRST, alsoAppId: SECOND, ...params }));
  await expect(page.locator("body")).toHaveAttribute("data-tag", "loaded");
  return afterBothSent(micro, "page_view");
};

for (const version of TRACKER_VERSIONS) {
  test.describe(`two tags on one page, tracker v${version}`, () => {
    test.afterEach(async ({ micro }) => {
      expect(await micro.bad()).toHaveLength(0);
      expect(await micro.consistent()).toBe(true);
    });

    test("each tag sends its page view, and its record of itself, once", async ({ page, micro }) => {
      const events = await openWithBothTags(page, micro, { version });

      expect(perTag(events, "page_view")).toEqual(ONCE_EACH);
      expect(perTag(events, "record")).toEqual(ONCE_EACH);
    });

    test("a transaction the page reports with window.trackTrans reaches each tag once", async ({ page, micro }) => {
      await openWithBothTags(page, micro, { version });
      await page.evaluate((order) => (window as never as PageApi).trackTrans(order), ORDER);

      const events = await afterBothSent(micro, "transaction");
      expect(perTag(events, "transaction")).toEqual(ONCE_EACH);
      expect(perTag(events, "transaction_item")).toEqual(ONCE_EACH);
    });

    test("a transaction a data source finds on the page reaches each tag once", async ({ page, micro }) => {
      await openWithBothTags(page, micro, { version, stimulus: "woocommerce" });

      const events = await afterBothSent(micro, "transaction");
      expect(perTag(events, "transaction")).toEqual(ONCE_EACH);
      // The WooCommerce stimulus is an order of two line items.
      expect(perTag(events, "transaction_item")).toEqual({ [FIRST]: 2, [SECOND]: 2 });
    });

    test("a sign-up the page reports with window.trackSignUp reaches each tag once", async ({ page, micro }) => {
      await openWithBothTags(page, micro, { version });
      await page.evaluate((signup) => (window as never as PageApi).trackSignUp(signup), SIGNUP);

      expect(perTag(await afterBothSent(micro, "sign_up"), "sign_up")).toEqual(ONCE_EACH);
    });

    test("cart events the page reports reach each tag once", async ({ page, micro }) => {
      await openWithBothTags(page, micro, { version });
      await page.evaluate((item) => {
        const api = window as never as PageApi;
        api.addToCart(item);
        api.removeFromCart(item);
      }, CART_ITEM);

      await afterBothSent(micro, "add_to_cart");
      const events = await afterBothSent(micro, "remove_from_cart");
      expect(perTag(events, "add_to_cart")).toEqual(ONCE_EACH);
      expect(perTag(events, "remove_from_cart")).toEqual(ONCE_EACH);
    });

    // The tags a page registers are the page's own, so one report fires them once, not once per tag.
    test("a third-party tag the page registered fires once for one reported transaction", async ({ page, micro }) => {
      const fired: string[] = [];
      await page.route("**/partner-pixel.gif*", (route) => {
        fired.push(new URL(route.request().url()).search);
        return route.fulfill({ status: 200, contentType: "image/gif", body: "" });
      });
      await openWithBothTags(page, micro, { version });

      await page.evaluate((order) => {
        const api = window as never as PageApi;
        api.registerThirdPartyTags({
          onTransaction: [{ type: "image", tag: "/partner-pixel.gif?id={transaction_id}" }],
        });
        api.trackTrans(order);
      }, ORDER);

      await afterBothSent(micro, "transaction");
      expect(fired).toEqual([`?id=${ORDER.id}`]);
    });
  });
}
