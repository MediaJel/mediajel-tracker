/**
 * The few browser globals the tag's page-level code touches, for tests (bun has no DOM): a window, a
 * document that can take an appended element, localStorage, and an Image whose `src` is recorded the
 * way a pixel request would be. Plus a stand-in for the tracker a tag builds.
 *
 * One window object is kept for the whole run. register-third-party-tags publishes
 * window.registerThirdPartyTags once, when it is first loaded, so every test file that needs it has
 * to find it on the same window whichever file loaded the module first.
 */
const storage = new Map<string, string>();
const firedPixels: string[] = [];
const fakeWindow: Record<string, any> = {};

class FakeImage {
  set src(url: string) {
    firedPixels.push(url);
  }
}

const GLOBALS = {
  window: fakeWindow,
  document: { body: { appendChild: () => undefined } },
  localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  },
  Image: FakeImage,
};

/** Call in beforeAll, before importing a module that touches the page. */
export const installFakePage = (): void => void Object.assign(globalThis, GLOBALS);

export const removeFakePage = (): void => {
  for (const name of Object.keys(GLOBALS)) delete (globalThis as any)[name];
};

/** Empties what earlier tests stored, fired and registered. */
export const resetFakePage = (): void => {
  storage.clear();
  firedPixels.length = 0;
  fakeWindow.registerThirdPartyTags?.({});
};

export const fakePage = { window: fakeWindow, firedPixels };

/**
 * A tracker as the tag builds it, recording what it is asked to send as "<event> <id>". A sign-up or
 * impression tag has no ecommerce handler, which `ecommerce: false` reproduces.
 */
export const fakeTracker = ({ appId = "app-1", ecommerce = true } = {}) => {
  const sent: string[] = [];
  const tracker: any = {
    context: { appId },
    initialize: () => undefined,
    record: () => undefined,
    trackSignup: (input: any) => sent.push(`sign_up ${input.uuid}`),
    ecommerce: ecommerce
      ? {
          trackTransaction: (input: any) => sent.push(`transaction ${input.id}`),
          trackAddToCart: (input: any) => sent.push(`add_to_cart ${input.sku}`),
          trackRemoveFromCart: (input: any) => sent.push(`remove_from_cart ${input.sku}`),
        }
      : undefined,
  };
  return { tracker, sent };
};
