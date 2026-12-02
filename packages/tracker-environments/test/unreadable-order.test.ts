/**
 * Data sources that read an order off the page — Sticky Leaf, Leafly, Magento's success page — must
 * send nothing when the order is not there to read.
 *
 * They used to get that for free: the lookup threw on the missing element and the surrounding catch
 * swallowed it. Null-safe lookups (528342df) removed the throw, and the same pages started sending a
 * transaction anyway, with a made-up id ("undefined - <date>", "N/A", "") and a NaN or partial
 * total. A made-up transaction also fires the partner purchase pixels and the Google Ads and
 * Bing Ads conversions.
 *
 * Each "sends nothing" case is paired with a page that does have the order, so a data source that
 * stopped sending altogether cannot pass. bun has no DOM, so every test builds the few globals its
 * data source touches, and timers are run by hand rather than waited for.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import observable from "@mediajel/tracker-core/utils/create-events-observable";

import leaflyDataSource from "../src/environment-data-sources/leafly";
import magentoDataSource from "../src/environment-data-sources/magento";
import stickyLeafDataSource from "../src/environment-data-sources/sticky-leaf";

const notifications: any[] = [];
const listener = (data: any) => notifications.push(data);
const transactions = () => notifications.map((n) => n.transactionEvent).filter(Boolean);

const PAGE_GLOBALS = ["window", "document", "sessionStorage", "XMLHttpRequest"];
const realTimers = {
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  setTimeout: globalThis.setTimeout,
};
const pending = new Map<number, { fn: () => void; repeats: boolean }>();
let nextTimerId = 1;

/** Runs every timer that is waiting once, the way one interval period passing would. */
const tick = () => {
  for (const [id, timer] of Array.from(pending)) {
    if (!timer.repeats) pending.delete(id);
    timer.fn();
  }
};

const schedule = (repeats: boolean) => (fn: () => void) => {
  pending.set(nextTimerId, { fn, repeats });
  return nextTimerId++;
};

beforeEach(() => {
  notifications.length = 0;
  pending.clear();
  observable.subscribe(listener);
  (globalThis as any).setInterval = schedule(true);
  (globalThis as any).setTimeout = schedule(false);
  (globalThis as any).clearInterval = (id: number) => void pending.delete(id);
});

afterEach(() => {
  observable.unsubscribe(listener);
  Object.assign(globalThis, realTimers);
  for (const name of PAGE_GLOBALS) delete (globalThis as any)[name];
});

/** A page as a data source sees it: a URL, some globals, and the elements its selectors find. */
const page = (url: string, elements: Record<string, object> = {}, globals: object = {}) => {
  const { href, pathname } = new URL(url);
  (globalThis as any).window = { location: { href, pathname }, tracker: () => undefined, ...globals };
  (globalThis as any).document = {
    querySelector: (selector: string) => elements[selector] ?? null,
    getElementById: (id: string) => elements[`#${id}`] ?? null,
  };
};

describe("Sticky Leaf", () => {
  const CHECKOUT = "https://shop.example/checkout/review";
  const reviewForm = { $sl: { cartReview: { form: { name: "order-form" } } } };
  const total = { "#total": { innerText: "Total: $42.50" } };

  test("a checkout page with the review form and a total sends the order", () => {
    page(CHECKOUT, total, reviewForm);
    stickyLeafDataSource();

    expect(transactions()).toHaveLength(1);
    expect(transactions()[0].id).toStartWith("order-form - ");
    expect(transactions()[0].total).toBe(42.5);
  });

  test("without the review form, nothing is sent", () => {
    page(CHECKOUT, total);
    stickyLeafDataSource();

    expect(notifications).toEqual([]);
  });

  test("without the total, nothing is sent", () => {
    page(CHECKOUT, {}, reviewForm);
    stickyLeafDataSource();

    expect(notifications).toEqual([]);
  });

  test("a page that is not the checkout sends nothing", () => {
    page("https://shop.example/menu", total, reviewForm);
    stickyLeafDataSource();

    expect(notifications).toEqual([]);
  });
});

describe("Leafly", () => {
  const ORDER_STATUS = "https://www.leafly.com/order-status/abc";
  const confirmation = (text: string) => ({
    "div.jsx-1636262898.content.open p.font-bold.mt-md": { textContent: text },
    ".price .font-bold.text-md": { textContent: "$20.00" },
  });
  // One period for the elements to be found, one for the tracker check.
  const run = () => {
    leaflyDataSource();
    tick();
    tick();
  };

  test("an order status page with an order number sends the order under that number", () => {
    page(ORDER_STATUS, confirmation("Order #12345"));
    run();

    expect(transactions()).toHaveLength(1);
    expect(transactions()[0].id).toBe("12345");
    expect(transactions()[0].total).toBe(20);
  });

  test("without an order number in the text, nothing is sent", () => {
    page(ORDER_STATUS, confirmation("Thanks for your order"));
    run();

    expect(notifications).toEqual([]);
  });
});

describe("Magento success page", () => {
  const SUCCESS = "https://shop.example/checkout/onepage/success/";
  const cart = {
    base_grand_total: "12.50",
    base_tax_amount: "1.00",
    base_shipping_amount: "1.50",
    items: [{ item_id: 7, name: "Tincture", price: "10.00", qty: 1 }],
  };
  const successBox = (span: object | null) => ({ ".checkout-success": { querySelector: () => span } });

  /** The page a moment after load: the cart Magento's API returned earlier is in sessionStorage. */
  const run = (elements: Record<string, object>) => {
    const stored = new Map<string, string>([
      ["key", "loaded"],
      ["pixelData", JSON.stringify(cart)],
    ]);
    page(SUCCESS, elements);
    (globalThis as any).sessionStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    };
    (globalThis as any).XMLHttpRequest = class {
      open() {}
    };
    magentoDataSource();
    tick();
    return stored;
  };

  test("with the stored cart and an order number, it sends the order", () => {
    const stored = run(successBox({ textContent: " 000123 " }));

    expect(transactions()).toHaveLength(1);
    expect(transactions()[0].id).toBe("000123");
    expect(transactions()[0].total).toBe(12.5);
    expect(transactions()[0].items).toHaveLength(1);
    expect(stored.get("pixelData")).toBe("0");
  });

  test("without the success box, nothing is sent and the stored cart is still cleared", () => {
    const stored = run({});

    expect(notifications).toEqual([]);
    expect(stored.get("pixelData")).toBe("0");
  });

  test("without an order number inside the success box, nothing is sent", () => {
    run(successBox(null));

    expect(notifications).toEqual([]);
  });
});
