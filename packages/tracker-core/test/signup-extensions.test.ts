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

type Extension = (tracker: SnowplowTracker) => SnowplowTracker;

const storage = new Map<string, string>();
const fired: string[] = [];

class FakeImage {
  set src(url: string) {
    fired.push(url);
  }
}

let withDeduplicationExtension: Extension;
let withRegisterThirdPartyTagsExtension: Extension;
let registerThirdPartyTags: (tags: object) => void;

// bun has no DOM. register-third-party-tags publishes window.registerThirdPartyTags when it is first
// loaded, so the fake window has to exist before the modules are imported.
beforeAll(async () => {
  (globalThis as any).window = {};
  (globalThis as any).document = { body: { appendChild: () => undefined } };
  (globalThis as any).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  };
  (globalThis as any).Image = FakeImage;

  withDeduplicationExtension = (await import("../src/snowplow/extensions/deduplicator")).default;
  withRegisterThirdPartyTagsExtension = (await import("../src/snowplow/extensions/register-third-party-tags")).default;
  registerThirdPartyTags = (globalThis as any).window.registerThirdPartyTags;
});

afterAll(() => {
  for (const name of ["window", "document", "localStorage", "Image"]) delete (globalThis as any)[name];
});

beforeEach(() => {
  storage.clear();
  fired.length = 0;
  registerThirdPartyTags({});
});

/** A tracker as the tag builds it; `ecommerce` is undefined on sign-up and impression tags. */
const fakeTracker = (ecommerce = false) => {
  const sent: string[] = [];
  const tracker: any = {
    context: { appId: "app-1" },
    initialize: () => undefined,
    record: () => undefined,
    trackSignup: (input: any) => sent.push(`sign_up ${input.uuid}`),
    ecommerce: ecommerce
      ? {
          trackTransaction: (input: any) => sent.push(`transaction ${input.id}`),
          trackAddToCart: (input: any) => sent.push(`add_to_cart ${input.name}`),
          trackRemoveFromCart: (input: any) => sent.push(`remove_from_cart ${input.name}`),
        }
      : undefined,
  };
  return { tracker, sent };
};

const SIGNUP = { uuid: "u-1", emailAddress: "someone@example.com" };
const ON_SIGNUP = { onSignup: [{ type: "image", tag: "https://pixel.example/signup.gif?u={signup_uuid}" }] };

describe("de-duplication on a tag without ecommerce", () => {
  test("a repeated sign-up is discarded, a different one is sent", () => {
    const { tracker, sent } = fakeTracker();
    withDeduplicationExtension(tracker);

    tracker.trackSignup(SIGNUP);
    tracker.trackSignup(SIGNUP);
    tracker.trackSignup({ ...SIGNUP, uuid: "u-2" });

    expect(sent).toEqual(["sign_up u-1", "sign_up u-2"]);
  });

  test("it is remembered on the next page load, which builds a new tracker", () => {
    const first = fakeTracker();
    withDeduplicationExtension(first.tracker).trackSignup(SIGNUP);

    const reloaded = fakeTracker();
    withDeduplicationExtension(reloaded.tracker).trackSignup(SIGNUP);

    expect(first.sent).toEqual(["sign_up u-1"]);
    expect(reloaded.sent).toEqual([]);
  });

  test("the tracker comes back without an ecommerce handler, as it went in", () => {
    const { tracker } = fakeTracker();
    expect(withDeduplicationExtension(tracker).ecommerce).toBeUndefined();
  });
});

describe("onSignup tags on a tag without ecommerce", () => {
  test("a sign-up fires the tags the site registered, with its values filled in", () => {
    const { tracker, sent } = fakeTracker();
    withRegisterThirdPartyTagsExtension(tracker);
    registerThirdPartyTags(ON_SIGNUP);

    tracker.trackSignup(SIGNUP);

    expect(sent).toEqual(["sign_up u-1"]);
    expect(fired).toEqual(["https://pixel.example/signup.gif?u=u-1"]);
  });

  // The order adapters/index.ts applies them in. The live tag does this too: the partner tag is
  // outside the de-duplication, so it fires on a repeat even though the event is not re-sent.
  test("applied after de-duplication, a repeat sends no event but still fires the tags", () => {
    const { tracker, sent } = fakeTracker();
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
    const { tracker, sent } = fakeTracker(true);
    withDeduplicationExtension(tracker);
    const order = { id: "order-1" };

    tracker.ecommerce.trackTransaction(order);
    tracker.ecommerce.trackTransaction(order);
    tracker.trackSignup(SIGNUP);
    tracker.trackSignup(SIGNUP);

    expect(sent).toEqual(["transaction order-1", "sign_up u-1"]);
  });

  test("a transaction fires the onTransaction tags", () => {
    const { tracker } = fakeTracker(true);
    withRegisterThirdPartyTagsExtension(tracker);
    registerThirdPartyTags({
      onTransaction: [{ type: "image", tag: "https://pixel.example/order.gif?id={transaction_id}" }],
    });

    tracker.ecommerce.trackTransaction({ id: "order-1", total: 42.5 });

    expect(fired).toEqual(["https://pixel.example/order.gif?id=order-1"]);
  });
});
