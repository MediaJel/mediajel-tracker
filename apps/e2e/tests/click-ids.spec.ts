import { Page } from "@playwright/test";

import { expect, test, TRACKER_VERSIONS } from "./fixtures";

/**
 * A Google Ads click carried off a landing page, whichever way the page sends its visitor on.
 *
 * Ads often land on a page that sends the visitor straight on to the store: a script redirect, a meta refresh, a button
 * whose handler sets location.href, a link, window.open. The gclid in the landing URL reaches the store (and so Google's
 * conversion tag there) only if the tag on the landing page adds it to wherever the page goes, and the earliest of these
 * leave before the tag has finished loading. Each case is a landing page with the tag as the first thing in its <head>,
 * where landing pages are told to put it, and a store on another site; the assertion is the URL the store was asked
 * for.
 *
 * The cases that must carry nothing assert on that same request, so each is its own control: the page did send the
 * visitor to the store, without the click.
 *
 * Needs no Snowplow Micro: nothing here reads the pipeline.
 */

const CLICK = "EAIaIQobChMIe2eClickIds_1-2";
const STORE_ORIGIN = "https://store.e2e.example";
const STORE = `${STORE_ORIGIN}/menu?ref=landing`;
const WITH_CLICK = `${STORE}&gclid=${CLICK}`;
/**
 * How late the click-ID runtime's chunk arrives, the way a CDN can be slow. A page that leaves at once has then left
 * long before it is there, so only the tag holding the navigation for it can carry the click: without the delay the
 * local rig answers so fast that the earliest cases would pass with no hold at all.
 */
const CHUNK_DELAY_MS = 500;

interface Landing {
  /** Added to the tag's query string, after appId and version. */
  tag?: string;
  /** What the page puts before the tag: window.overrides, a consent default. */
  before?: string;
  /** What follows the tag in <head>. */
  head?: string;
  body?: string;
}

/** The click-ID runtime's own chunk, which the entry script downloads only where the runtime will run. */
const RUNTIME_CHUNK = /\/google-click-ids\.[0-9a-f]+\.js$/;

/** The requests the page makes for the runtime chunk, from here on. */
const runtimeRequests = (page: Page): string[] => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (RUNTIME_CHUNK.test(new URL(request.url()).pathname)) asked.push(request.url());
  });
  return asked;
};

const html = ({ tag = "", before = "", head = "", body = "landing" }: Landing, version: string): string =>
  `<!doctype html><html><head><meta charset="utf-8">${before}` +
  `<script src="/tag/index.js?appId=e2e-click-ids&version=${version}${tag}"></script>` +
  `${head}</head><body>${body}</body></html>`;

/**
 * Opens `landing`, served at /landing/ on the rig's origin with the click in its URL, and answers the store. `store`
 * resolves, once the visitor has arrived there, to the first URL the store was asked for.
 */
const open = async (page: Page, landing: Landing, version: string): Promise<{ store: Promise<string> }> => {
  await page.route(
    (url) => url.pathname === "/landing/",
    (route) => route.fulfill({ contentType: "text/html", body: html(landing, version) }),
  );
  await page.route(`${STORE_ORIGIN}/**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>store</title>store" }),
  );
  await page.route(RUNTIME_CHUNK, async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY_MS));
    await route.fulfill({ response });
  });
  const asked = page.waitForRequest((request) => request.url().startsWith(`${STORE_ORIGIN}/`), { timeout: 15_000 });
  await page.goto(`/landing/?gclid=${CLICK}`, { waitUntil: "commit" });
  const store = asked.then(async (request) => {
    await page.waitForURL((url) => url.origin === STORE_ORIGIN);
    return request.url();
  });
  return { store };
};

const storeUrl = async (page: Page, landing: Landing, version: string): Promise<string> =>
  (await open(page, landing, version)).store;

/** Clicks the page's #go once the tag's click-ID runtime has started. */
const clickOnceStarted = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    () => typeof (window as never as { mjPrepareGoogleConversion?: unknown }).mjPrepareGoogleConversion === "function",
  );
  await page.click("#go", { noWaitAfter: true });
};

const REDIRECT = `<script>location.replace(${JSON.stringify(STORE)})</script>`;
const ON = "&clickIds=true";

for (const version of TRACKER_VERSIONS) {
  test.describe(`tracker v${version}`, () => {
    test("a script redirect as the page loads carries the click", async ({ page }) => {
      const asked = runtimeRequests(page);
      expect(await storeUrl(page, { tag: ON, head: REDIRECT }, version)).toBe(WITH_CLICK);
      // The control for the case below where the runtime must not be asked for.
      expect(asked).toHaveLength(1);
    });

    test("a meta refresh as the page loads carries the click", async ({ page }) => {
      const head = `<meta http-equiv="refresh" content="0;url=${STORE}">`;
      expect(await storeUrl(page, { tag: ON, head }, version)).toBe(WITH_CLICK);
    });

    test("a button tapped straight away that sets location.href carries the click", async ({ page }) => {
      const body = `<button id="go" onclick='location.href=${JSON.stringify(STORE)}'>Shop</button>`;
      const { store } = await open(page, { tag: ON, body }, version);
      await page.click("#go", { noWaitAfter: true });
      expect(await store).toBe(WITH_CLICK);
    });

    test("a link carries the click", async ({ page }) => {
      const { store } = await open(page, { tag: ON, body: `<a id="go" href="${STORE}">Shop</a>` }, version);
      await clickOnceStarted(page);
      expect(await store).toBe(WITH_CLICK);
    });

    test("window.open carries the click", async ({ page }) => {
      const body = `<button id="go" onclick='window.open(${JSON.stringify(STORE)}, "_self")'>Shop</button>`;
      const { store } = await open(page, { tag: ON, body }, version);
      await clickOnceStarted(page);
      expect(await store).toBe(WITH_CLICK);
    });

    test.describe("and nothing is carried", () => {
      test("on a site that isn't on the rollout list, without clickIds=true", async ({ page }) => {
        expect(await storeUrl(page, { head: REDIRECT }, version)).toBe(STORE);
      });

      test("with decorateLinks=false", async ({ page }) => {
        expect(await storeUrl(page, { tag: `${ON}&decorateLinks=false`, head: REDIRECT }, version)).toBe(STORE);
      });

      test("when window.overrides set before the tag turns click IDs off", async ({ page }) => {
        const before = `<script>window.overrides = { clickIds: "false" }</script>`;
        expect(await storeUrl(page, { tag: ON, before, head: REDIRECT }, version)).toBe(STORE);
      });

      // disabledParams is applied to the settings the tag starts with, not only to its final ones, so
      // the runtime is not even asked for. The store URL alone would not show that: the final settings
      // arrive in time to stop the carrying on a rig with no custom tags to wait for.
      test("when window.overrides set before the tag disables the tag's own clickIds=true", async ({ page }) => {
        const asked = runtimeRequests(page);
        const before = `<script>window.overrides = { disabledParams: "clickIds" }</script>`;
        expect(await storeUrl(page, { tag: ON, before, head: REDIRECT }, version)).toBe(STORE);
        expect(asked).toHaveLength(0);
      });

      test("when consent mode denies ad_storage", async ({ page }) => {
        const before = `<script>window.dataLayer = [["consent", "default", { ad_storage: "denied" }]]</script>`;
        expect(await storeUrl(page, { tag: ON, before, head: REDIRECT }, version)).toBe(STORE);
      });

      test("with Global Privacy Control", async ({ page }) => {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, "globalPrivacyControl", { get: () => true, configurable: true });
        });
        expect(await storeUrl(page, { tag: ON, head: REDIRECT }, version)).toBe(STORE);
      });
    });
  });
}
