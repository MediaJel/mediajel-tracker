/**
 * The entry script's side (packages/tracker-core/src/google-click-ids/load.ts): downloading the click-ID runtime as soon
 * as the tag runs, holding the landing page's script navigations until the runtime carries the click in its URL, and
 * handing that carrier to the runtime once the tag's settings are final. The downloaded runtime is the real carryLanding
 * with a startClickIds that records how it was started; the download settles when a test says, and so does the hold's
 * timer. The page's Navigation API is a fake (test/support/fake-navigation.ts).
 */
import { describe, expect, test } from "bun:test";

import { carryLanding } from "../../src/google-click-ids";
import { beginClickIds } from "../../src/google-click-ids/load";
import { fakeNavigation } from "../support/fake-navigation";

const G = "EAIaIQobChMItestGclid_1-2";
const STORE = "https://shop.store.example/menu";
const AS_IT_WAS = [{ type: "push", url: STORE }];
const WITH_CLICK = [{ type: "push", url: `${STORE}?gclid=${G}` }];

const fakeWindow = (url = `https://lp.unlisted.test/?gclid=${G}`, dataLayer: unknown[] = []) => {
  const page = fakeNavigation();
  const timers: (() => void)[] = [];
  const location = { href: url, hostname: new URL(url).hostname, ...page.location };
  const win: any = {
    location,
    navigation: page.navigation,
    navigator: {},
    dataLayer,
    performance: { getEntriesByType: () => [{ name: url }] },
    open: () => null,
    setTimeout: (run: () => void) => timers.push(run),
    clearTimeout: () => undefined,
    addEventListener: () => undefined,
    document: { readyState: "complete", location, addEventListener: () => undefined },
  };
  win.self = win;
  win.top = win;
  return { ...page, win, timers };
};

// The runtime chunk: every download asked for settles when the test calls arrive() or fail().
const runtimeStub = () => {
  const started: { context: any; carrier: any }[] = [];
  let downloads = 0;
  let arrive!: () => void;
  let fail!: () => void;
  const chunk = new Promise<any>((resolve, reject) => {
    arrive = () =>
      resolve({ carryLanding, startClickIds: (context: any, carrier: any) => started.push({ context, carrier }) });
    fail = () => reject(new Error("chunk failed"));
  });
  const download = () => {
    downloads += 1;
    return chunk;
  };
  return { download, started, arrive, fail, downloads: () => downloads };
};

const settings = (extra: Record<string, string> = {}) => ({ appId: "lp-1", clickIds: "true", ...extra }) as any;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("beginClickIds", () => {
  test("downloads the runtime as soon as the tag runs and holds a script navigation until it has arrived; the navigation then carries the click", async () => {
    const page = fakeWindow();
    const runtime = runtimeStub();
    beginClickIds(settings(), page.win, runtime.download);
    expect(runtime.downloads()).toBe(1);
    expect(page.navigate(STORE)).toBe(true);
    expect(page.went).toEqual([]);
    runtime.arrive();
    await settle();
    expect(page.went).toEqual(WITH_CLICK);
  });

  test.each([
    ["can't be downloaded", (runtime: ReturnType<typeof runtimeStub>) => runtime.fail()],
    ["takes longer than the hold allows", (_: unknown, page: ReturnType<typeof fakeWindow>) => page.timers[0]()],
  ])("when the runtime %s, the held navigation goes ahead as it was", async (_, letGo: any) => {
    const page = fakeWindow();
    const runtime = runtimeStub();
    beginClickIds(settings(), page.win, runtime.download);
    page.navigate(STORE);
    letGo(runtime, page);
    await settle();
    expect(page.went).toEqual(AS_IT_WAS);
  });

  test("a download that fails straight away doesn't throw into the page, and holds nothing", () => {
    const page = fakeWindow();
    const download = () => {
      throw new Error("no chunk");
    };
    expect(() => beginClickIds(settings(), page.win, download)).not.toThrow();
    expect(page.navigate(STORE)).toBe(false);
  });

  test("ad storage denied by consent mode: the held navigation goes ahead without the click", async () => {
    const page = fakeWindow(undefined, [["consent", "default", { ad_storage: "denied" }]]);
    const runtime = runtimeStub();
    beginClickIds(settings(), page.win, runtime.download);
    page.navigate(STORE);
    runtime.arrive();
    await settle();
    expect(page.went).toEqual(AS_IT_WAS);
  });

  test("start() hands the runtime the final settings and the carrier, from the same download", async () => {
    const page = fakeWindow();
    const runtime = runtimeStub();
    const loader = beginClickIds(settings(), page.win, runtime.download);
    loader.start(settings({ carryInUrl: "false" }));
    runtime.arrive();
    await settle();
    expect(runtime.downloads()).toBe(1);
    expect(runtime.started).toHaveLength(1);
    expect(runtime.started[0].context.carryInUrl).toBe("false");
    expect(runtime.started[0].carrier).not.toBeNull();
  });

  test.each([
    ["before the runtime arrives", false],
    ["after the runtime arrived", true],
  ])(
    "final settings that turn click IDs off %s (custom tags, window.overrides): nothing is held or carried, and the runtime never starts",
    async (_, arrivedFirst) => {
      const page = fakeWindow();
      const runtime = runtimeStub();
      const loader = beginClickIds(settings(), page.win, runtime.download);
      if (arrivedFirst) {
        runtime.arrive();
        await settle();
      }
      loader.start(settings({ clickIds: "false" }));
      runtime.arrive();
      await settle();
      expect(page.navigate(STORE)).toBe(false);
      expect(page.went).toEqual(AS_IT_WAS);
      expect(runtime.started).toEqual([]);
    },
  );

  test("stop() (the tag turned out to be disabled) lets a held navigation go as it was, and carries nothing after", async () => {
    const page = fakeWindow();
    const runtime = runtimeStub();
    const loader = beginClickIds(settings(), page.win, runtime.download);
    page.navigate(STORE);
    loader.stop();
    expect(page.went).toEqual(AS_IT_WAS);
    runtime.arrive();
    await settle();
    expect(page.navigate(STORE)).toBe(false);
  });

  test("when the runtime couldn't be downloaded, start() starts nothing and doesn't throw", async () => {
    const runtime = runtimeStub();
    const loader = beginClickIds(settings(), fakeWindow().win, runtime.download);
    runtime.fail();
    await settle();
    expect(() => loader.start(settings())).not.toThrow();
    await settle();
    expect(runtime.started).toEqual([]);
  });

  test.each([
    ["a landing URL without a click", "https://lp.unlisted.test/menu", {}],
    ["decorateLinks=false", undefined, { decorateLinks: "false" }],
  ])("%s: the runtime still downloads (it carries a stored click), and nothing is held", (_, url, extra) => {
    const page = fakeWindow(url);
    const runtime = runtimeStub();
    beginClickIds(settings(extra), page.win, runtime.download);
    expect(runtime.downloads()).toBe(1);
    expect(page.navigate(STORE)).toBe(false);
  });

  test.each([
    ["a site that isn't on the rollout list", {}],
    ["a disabled tag", { clickIds: "true", enable: "false" }],
    ["an impression pixel", { clickIds: "true", event: "impression" }],
  ])("%s downloads and holds nothing early; start() still decides with the final settings", async (_, extra) => {
    const page = fakeWindow();
    const runtime = runtimeStub();
    const loader = beginClickIds({ appId: "lp-1", ...extra } as any, page.win, runtime.download);
    expect(runtime.downloads()).toBe(0);
    expect(page.listening()).toBe(0);
    loader.start(settings());
    runtime.arrive();
    await settle();
    expect(runtime.started).toHaveLength(1);
    expect(runtime.started[0].carrier).toBeNull();
  });
});
