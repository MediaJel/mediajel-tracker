/**
 * Sign-ups through the two extensions every tag applies (packages/tracker-core/src/snowplow/extensions/
 * deduplicator.ts and register-third-party-tags.ts), on a tag that has no ecommerce handler: event=signup
 * and event=impression tags, where the tracker's `ecommerce` is undefined.
 *
 * Those are exactly the tags that send sign-ups, so both wrappers have to apply there: a repeated
 * sign-up is discarded, and the tags a site registered for onSignup fire. An early return on the
 * missing ecommerce handler once skipped both, and the sign-up pixel re-sent its event on every
 * page load.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import type { SnowplowTracker } from "../src/snowplow/types";
import { fakePage, fakeTracker, installFakePage, removeFakePage, resetFakePage } from "./support/fake-page";

type Extension = (tracker: SnowplowTracker) => SnowplowTracker;

const fired = fakePage.firedPixels;
const registerThirdPartyTags = (tags: object) => fakePage.window.registerThirdPartyTags(tags);

let withDeduplicationExtension: Extension;
let withRegisterThirdPartyTagsExtension: Extension;

// The fake window has to exist before the modules are imported (see support/fake-page.ts).
beforeAll(async () => {
  installFakePage();
  withDeduplicationExtension = (await import("../src/snowplow/extensions/deduplicator")).default;
  withRegisterThirdPartyTagsExtension = (await import("../src/snowplow/extensions/register-third-party-tags")).default;
});

afterAll(removeFakePage);
beforeEach(resetFakePage);

const SIGNUP = { uuid: "u-1", emailAddress: "someone@example.com" };
const ON_SIGNUP = { onSignup: [{ type: "image", tag: "https://pixel.example/signup.gif?u={signup_uuid}" }] };
/** A sign-up or impression tag: the tracker it builds has no ecommerce handler. */
const signupTag = () => fakeTracker({ ecommerce: false });

describe("de-duplication on a tag without ecommerce", () => {
  test("a repeated sign-up is discarded, a different one is sent", () => {
    const { tracker, sent } = signupTag();
    withDeduplicationExtension(tracker);

    tracker.trackSignup(SIGNUP);
    tracker.trackSignup(SIGNUP);
    tracker.trackSignup({ ...SIGNUP, uuid: "u-2" });

    expect(sent).toEqual(["sign_up u-1", "sign_up u-2"]);
  });

  test("it is remembered on the next page load, which builds a new tracker", () => {
    const first = signupTag();
    withDeduplicationExtension(first.tracker).trackSignup(SIGNUP);

    const reloaded = signupTag();
    withDeduplicationExtension(reloaded.tracker).trackSignup(SIGNUP);

    expect(first.sent).toEqual(["sign_up u-1"]);
    expect(reloaded.sent).toEqual([]);
  });

  test("the tracker comes back without an ecommerce handler, as it went in", () => {
    const { tracker } = signupTag();
    expect(withDeduplicationExtension(tracker).ecommerce).toBeUndefined();
  });
});

describe("onSignup tags on a tag without ecommerce", () => {
  test("a sign-up fires the tags the site registered, with its values filled in", () => {
    const { tracker, sent } = signupTag();
    withRegisterThirdPartyTagsExtension(tracker);
    registerThirdPartyTags(ON_SIGNUP);

    tracker.trackSignup(SIGNUP);

    expect(sent).toEqual(["sign_up u-1"]);
    expect(fired).toEqual(["https://pixel.example/signup.gif?u=u-1"]);
  });

  // The order adapters/index.ts applies them in. The live tag does this too: the partner tag is
  // outside the de-duplication, so it fires on a repeat even though the event is not re-sent.
  test("applied after de-duplication, a repeat sends no event but still fires the tags", () => {
    const { tracker, sent } = signupTag();
    withRegisterThirdPartyTagsExtension(withDeduplicationExtension(tracker));
    registerThirdPartyTags(ON_SIGNUP);

    tracker.trackSignup(SIGNUP);
    tracker.trackSignup(SIGNUP);

    expect(sent).toEqual(["sign_up u-1"]);
    expect(fired).toHaveLength(2);
  });
});

describe("a tag with ecommerce is handled as before", () => {
  test("transactions are de-duplicated by id, sign-ups by uuid and email", () => {
    const { tracker, sent } = fakeTracker();
    withDeduplicationExtension(tracker);
    const order = { id: "order-1" };

    tracker.ecommerce.trackTransaction(order);
    tracker.ecommerce.trackTransaction(order);
    tracker.trackSignup(SIGNUP);
    tracker.trackSignup(SIGNUP);

    expect(sent).toEqual(["transaction order-1", "sign_up u-1"]);
  });

  test("a transaction fires the onTransaction tags", () => {
    const { tracker } = fakeTracker();
    withRegisterThirdPartyTagsExtension(tracker);
    registerThirdPartyTags({
      onTransaction: [{ type: "image", tag: "https://pixel.example/order.gif?id={transaction_id}" }],
    });

    tracker.ecommerce.trackTransaction({ id: "order-1", total: 42.5 });

    expect(fired).toEqual(["https://pixel.example/order.gif?id=order-1"]);
  });
});
