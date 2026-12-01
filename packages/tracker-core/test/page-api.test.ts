/**
 * What a page reports through window.trackTrans, trackSignUp, addToCart and removeFromCart
 * (packages/tracker-core/src/snowplow/page-api.ts) goes once to every appId on the page.
 *
 * Before, each tag assigned its own handlers over the last tag's, so the page reached one tag — the
 * one that happened to start last — and the others were only covered by that tag's Snowplow
 * commands running on every tracker. With each tag's commands on its own tracker, the page API has
 * to tell each appId itself, and still behave as it always did on a page with one appId.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import type { SnowplowTracker } from "../src/snowplow/types";
import { fakePage, fakeTracker, installFakePage, removeFakePage, resetFakePage } from "./support/fake-page";

const page = fakePage.window;

let createPageApi: () => (tracker: SnowplowTracker) => void;
let withRegisterThirdPartyTagsExtension: (tracker: SnowplowTracker) => SnowplowTracker;
/** A page of its own for each test: the tags it has seen are not shared between them. */
let exposeToPage: (tracker: SnowplowTracker) => void;

// The fake window has to exist before the modules are imported (see support/fake-page.ts).
beforeAll(async () => {
  installFakePage();
  await import("../src/snowplow/page-api").then(({ createPageApi: create }) => {
    createPageApi = create;
  });
  await import("../src/snowplow/extensions/register-third-party-tags").then(({ default: extension }) => {
    withRegisterThirdPartyTagsExtension = extension;
  });
});

afterAll(removeFakePage);

beforeEach(() => {
  resetFakePage();
  exposeToPage = createPageApi();
});

const ORDER = { id: "order-1", total: 42.5 };
const CART_ITEM = { sku: "sku-1" };
const SIGNUP = { uuid: "u-1" };

describe("a page with two appIds", () => {
  test("each report reaches both, once", () => {
    const a = fakeTracker({ appId: "a" });
    const b = fakeTracker({ appId: "b" });
    exposeToPage(a.tracker);
    exposeToPage(b.tracker);

    page.trackTrans(ORDER);
    page.trackSignUp(SIGNUP);
    page.addToCart(CART_ITEM);
    page.removeFromCart(CART_ITEM);

    const once = ["transaction order-1", "sign_up u-1", "add_to_cart sku-1", "remove_from_cart sku-1"];
    expect(a.sent).toEqual(once);
    expect(b.sent).toEqual(once);
  });

  // It used to depend on which tag started last: after a sign-up pixel, window.trackTrans did nothing.
  test.each([
    ["the sign-up pixel starts last", ["shop", "pixel"]],
    ["the sign-up pixel starts first", ["pixel", "shop"]],
  ])("a transaction reaches the tag that tracks them when %s", (_, order) => {
    const tags = {
      shop: fakeTracker({ appId: "shop" }),
      pixel: fakeTracker({ appId: "pixel", ecommerce: false }),
    };
    order.forEach((name) => exposeToPage(tags[name as keyof typeof tags].tracker));

    page.trackTrans(ORDER);
    page.trackSignUp(SIGNUP);

    expect(tags.shop.sent).toEqual(["transaction order-1", "sign_up u-1"]);
    expect(tags.pixel.sent).toEqual(["sign_up u-1"]);
  });

  test("a tag that fails does not keep the report from the next one", () => {
    const broken = fakeTracker({ appId: "a" });
    broken.tracker.ecommerce.trackTransaction = () => {
      throw new Error("this tag failed");
    };
    const b = fakeTracker({ appId: "b" });
    exposeToPage(broken.tracker);
    exposeToPage(b.tracker);

    expect(() => page.trackTrans(ORDER)).not.toThrow();
    expect(b.sent).toEqual(["transaction order-1"]);
  });

  // The tags a page registers are the page's own: one report fires them once, not once per appId.
  test("the third-party tags the page registered fire once per report", () => {
    const a = fakeTracker({ appId: "a" });
    const b = fakeTracker({ appId: "b" });
    exposeToPage(withRegisterThirdPartyTagsExtension(a.tracker));
    exposeToPage(withRegisterThirdPartyTagsExtension(b.tracker));
    page.registerThirdPartyTags({
      onTransaction: [{ type: "image", tag: "https://pixel.example/order.gif?id={transaction_id}" }],
    });

    page.trackTrans(ORDER);
    page.trackTrans({ ...ORDER, id: "order-2" });

    expect(a.sent).toEqual(["transaction order-1", "transaction order-2"]);
    expect(b.sent).toEqual(["transaction order-1", "transaction order-2"]);
    expect(fakePage.firedPixels).toEqual([
      "https://pixel.example/order.gif?id=order-1",
      "https://pixel.example/order.gif?id=order-2",
    ]);
  });
});

describe("a page whose tags share one appId behaves as it always has", () => {
  test("one tag: the report goes to it", () => {
    const only = fakeTracker();
    exposeToPage(only.tracker);

    page.trackTrans(ORDER);

    expect(only.sent).toEqual(["transaction order-1"]);
  });

  // They share one Snowplow tracker, so they get one report between them: the later tag's, as before.
  test("the same tag twice: one report, to the one that started last", () => {
    const first = fakeTracker();
    const second = fakeTracker();
    exposeToPage(first.tracker);
    exposeToPage(second.tracker);

    page.trackTrans(ORDER);
    page.trackSignUp(SIGNUP);

    expect(first.sent).toEqual([]);
    expect(second.sent).toEqual(["transaction order-1", "sign_up u-1"]);
  });

  test("a tag and its own sign-up pixel: the transaction still reaches the tag", () => {
    const shop = fakeTracker();
    const pixel = fakeTracker({ ecommerce: false });
    exposeToPage(shop.tracker);
    exposeToPage(pixel.tracker);

    page.trackTrans(ORDER);

    expect(shop.sent).toEqual(["transaction order-1"]);
    expect(pixel.sent).toEqual([]);
  });

  test("no tag tracks transactions: reporting one does nothing, and does not throw", () => {
    const pixel = fakeTracker({ ecommerce: false });
    exposeToPage(pixel.tracker);

    expect(() => page.trackTrans(ORDER)).not.toThrow();
    expect(pixel.sent).toEqual([]);
  });
});

describe("the functions on the page", () => {
  test("stay the same functions when another tag joins, so a reference taken early reaches it too", () => {
    const a = fakeTracker({ appId: "a" });
    exposeToPage(a.tracker);
    const takenEarly = page.trackTrans;

    const b = fakeTracker({ appId: "b" });
    exposeToPage(b.tracker);
    takenEarly(ORDER);

    expect(page.trackTrans).toBe(takenEarly);
    expect(b.sent).toEqual(["transaction order-1"]);
  });

  // Extensions replace a tracker's methods after it was built; the report has to use the current one.
  test("use the handler a tag has at the time of the report", () => {
    const { tracker, sent } = fakeTracker();
    exposeToPage(tracker);
    tracker.ecommerce.trackTransaction = (input: any) => sent.push(`wrapped ${input.id}`);

    page.trackTrans(ORDER);

    expect(sent).toEqual(["wrapped order-1"]);
  });
});
