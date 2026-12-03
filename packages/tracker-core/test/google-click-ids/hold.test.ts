/**
 * The navigation hold (packages/tracker-core/src/google-click-ids/hold.ts): while the click-ID runtime downloads, a
 * navigation the page starts from script waits, and goes ahead when the hold is released or its time is up. The page's
 * Navigation API is a fake (test/support/fake-navigation.ts), and the hold's timer runs when a test says.
 */
import { describe, expect, test } from "bun:test";

import { holdNavigations } from "../../src/google-click-ids/hold";
import { fakeNavigation } from "../support/fake-navigation";

const STORE = "https://shop.store.example/menu";

const fakeWindow = () => {
  const page = fakeNavigation();
  const timers: { run: () => void; ms: number; cleared: boolean }[] = [];
  const win: any = {
    location: { href: "https://lp.landing.example/?gclid=abc", ...page.location },
    navigation: page.navigation,
    setTimeout: (run: () => void, ms: number) => timers.push({ run, ms, cleared: false }) - 1,
    clearTimeout: (id: number) => {
      timers[id].cleared = true;
    },
  };
  return { ...page, win, timers };
};

describe("holdNavigations", () => {
  test("holds a navigation started from script, and redoes it when released", () => {
    const page = fakeWindow();
    const hold = holdNavigations(page.win)!;
    expect(page.navigate(STORE)).toBe(true);
    expect(page.went).toEqual([]);
    hold.release();
    expect(page.went).toEqual([{ type: "push", url: STORE }]);
  });

  test("only the latest navigation held goes ahead, as only it would have; location.replace(…) stays a replace", () => {
    const page = fakeWindow();
    const hold = holdNavigations(page.win)!;
    page.navigate("https://first.example/");
    page.navigate(STORE, { navigationType: "replace" });
    hold.release();
    expect(page.went).toEqual([{ type: "replace", url: STORE }]);
  });

  test.each([
    ["a link a visitor followed", { userInitiated: true, sourceElement: { tagName: "A" } }],
    ["a form post", { formData: {} }],
    ["back/forward", { navigationType: "traverse" }],
    ["a navigation the page's own code cancelled", { defaultPrevented: true }],
  ])("lets %s through", (_, overrides) => {
    const page = fakeWindow();
    holdNavigations(page.win);
    expect(page.navigate(STORE, overrides)).toBe(false);
  });

  test.each([
    ["a tel: link", "tel:+15555550123"],
    ["a mailto: link", "mailto:hello@landing.example"],
    ["an app link", "myapp://open?item=1"],
  ])("lets %s set from script through at once: it never carries the click", (_, url) => {
    const page = fakeWindow();
    holdNavigations(page.win);
    expect(page.navigate(url)).toBe(false);
    expect(page.went).toEqual([{ type: "push", url }]);
  });

  test("lets go by itself after two seconds", () => {
    const page = fakeWindow();
    holdNavigations(page.win);
    page.navigate(STORE);
    expect(page.timers.map((timer) => timer.ms)).toEqual([2000]);
    page.timers[0].run();
    expect(page.went).toEqual([{ type: "push", url: STORE }]);
  });

  test("once released it stops listening and clears its timer; releasing again, or the timer firing anyway, does nothing", () => {
    const page = fakeWindow();
    const hold = holdNavigations(page.win, 500)!;
    page.navigate(STORE);
    hold.release();
    hold.release();
    page.timers[0].run();
    expect(page.timers[0]).toMatchObject({ ms: 500, cleared: true });
    expect(page.listening()).toBe(0);
    expect(page.navigate("https://other.example/")).toBe(false);
    expect(page.went).toEqual([
      { type: "push", url: STORE },
      { type: "push", url: "https://other.example/" },
    ]);
  });

  test("released with nothing held, the page stays where it is", () => {
    const page = fakeWindow();
    holdNavigations(page.win)!.release();
    expect(page.went).toEqual([]);
  });

  test("where the listener can't be removed, released still means nothing more is held", () => {
    const page = fakeWindow();
    (page.navigation as any).removeEventListener = undefined;
    holdNavigations(page.win)!.release();
    expect(page.navigate(STORE)).toBe(false);
  });

  test("a redo the browser refuses doesn't throw into the page", () => {
    const page = fakeWindow();
    const hold = holdNavigations(page.win)!;
    page.navigate(STORE);
    page.win.location.assign = () => {
      throw new Error("blocked");
    };
    expect(() => hold.release()).not.toThrow();
  });

  test("a browser without the Navigation API holds nothing and sets no timer", () => {
    const page = fakeWindow();
    page.win.navigation = undefined;
    expect(holdNavigations(page.win)).toBeNull();
    page.win.navigation = {};
    expect(holdNavigations(page.win)).toBeNull();
    expect(page.timers).toEqual([]);
  });
});
