/**
 * Unit tests for the Ecwid data source (src/environment-data-sources/ecwid.ts).
 *
 * Run: `bun test` from packages/tracker-environments.
 *
 * How they work: each test builds the page an Ecwid store would show (its URL, the confirmation
 * elements, the order Ecwid keeps in localStorage, the Ecwid API), runs the data source once and
 * inspects what it emitted on the events observable. bun has no DOM, so the tests build the few
 * globals the data source touches, and timers are run by hand rather than waited for.
 *
 * What they cover:
 *   - the confirmation page after a full load (back from an off-site payment page) and without a
 *     reload (Ecwid's OnPageLoaded event), and both at once
 *   - the stored order, and the page as its fallback when the stored order is another order,
 *     unreadable or incomplete
 *   - every case that must send nothing
 *   - the buyer's details in the stored order never reaching the event
 *   - the older route, a site printing window.transactionOrder / window.transactionItems
 *
 * Regression: before the confirmation page was read, a store without those two globals sent no
 * order at all. "a confirmation page with the stored order sends the order" fails on that code.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import observable from "@mediajel/tracker-core/utils/create-events-observable";
import { EventsObservableEvents } from "@mediajel/tracker-core/types";

import ecwidDataSource from "../src/environment-data-sources/ecwid";
import {
  BUYER_EMAIL,
  BUYER_IP_ADDRESS,
  STORED_ORDER_KEY,
  storedOrder,
  storedOrderResult,
} from "./__fixtures__/ecwid-orders";

type Notification = Partial<EventsObservableEvents>;
type PageListener = (page: { type?: string }) => void;

const CONFIRMATION_URL = "https://shop.example/products/checkout/order-confirmation?orderId=677894403";
const CART_URL = "https://shop.example/products/cart";
const POLL_TIMEOUT_MS = 30000;

const notifications: Notification[] = [];
const listener = (data: Notification) => void notifications.push(data);
const transactions = () => notifications.map((notification) => notification.transactionEvent).filter(Boolean);

const PAGE_GLOBALS = ["window", "document", "localStorage"];
const realTimers = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
const realNow = Date.now;
const pending = new Map<number, () => void>();
let nextTimerId = 1;
let now = 0;

/** Runs every waiting interval once, the way one polling period passing would. */
const tick = () => Array.from(pending.values()).forEach((run) => run());

beforeEach(() => {
  notifications.length = 0;
  pending.clear();
  now = 0;
  observable.subscribe(listener);
  Date.now = () => now;
  (globalThis as any).setInterval = (run: () => void) => {
    pending.set(nextTimerId, run);
    return nextTimerId++;
  };
  (globalThis as any).clearInterval = (id: number) => void pending.delete(id);
});

afterEach(() => {
  observable.unsubscribe(listener);
  Object.assign(globalThis, realTimers);
  Date.now = realNow;
  for (const name of PAGE_GLOBALS) delete (globalThis as any)[name];
});

interface ItemRow {
  title: string;
  count: string;
  price: string;
}

interface ConfirmationPage {
  orderNumber?: string;
  total?: string;
  rows?: ItemRow[];
}

const text = (textContent: string) => ({ textContent });

/** An item row as the confirmation page draws it; the totals row uses the same class with no title. */
const itemRow = ({ title, count, price }: ItemRow) => {
  const parts: Record<string, object> = {
    ".ec-cart-item__title": text(title),
    ".ec-cart-item__count-inner": text(count),
    ".ec-cart-item__price-inner": text(price),
  };
  return { querySelector: (selector: string) => parts[selector] ?? null };
};
const totalsRow = { querySelector: () => null };

const GUMMIES: ItemRow = { title: "3Chi Comfortably Numb D8/CBN Gummies", count: "× 1", price: "$4.99" };

/** The elements of a drawn confirmation page. Pass `undefined` for a part the page has not drawn. */
const confirmationElements = ({
  orderNumber = "Order #211",
  total = "$11.98",
  rows = [GUMMIES],
}: ConfirmationPage = {}) => {
  const itemRows = rows.map(itemRow);
  const first: Record<string, object | undefined> = {
    ".ec-confirmation__number.ec-header-h5": orderNumber === "" ? undefined : text(orderNumber),
    ".ec-confirmation__order-confirmation-total": total === "" ? undefined : text(total),
    ".ec-cart-item__title": rows[0] && text(rows[0].title),
    ".ec-cart-item__count-inner": rows[0] && text(rows[0].count),
  };
  return {
    querySelector: (selector: string) => first[selector] ?? null,
    querySelectorAll: (selector: string) => (selector === ".ec-cart-item" ? [...itemRows, totalsRow] : []),
  };
};

const emptyDocument = { querySelector: () => null, querySelectorAll: () => [] };

const storage = (entries: Record<string, string>) => ({
  get length() {
    return Object.keys(entries).length;
  },
  key: (index: number) => Object.keys(entries)[index] ?? null,
  getItem: (key: string) => entries[key] ?? null,
});

/** The Ecwid storefront API, with a way for the test to show a page the way the store would. */
const ecwidApi = () => {
  const listeners: PageListener[] = [];
  return {
    api: { OnPageLoaded: { add: (pageListener: PageListener) => void listeners.push(pageListener) } },
    showPage: (type: string) => listeners.forEach((pageListener) => pageListener({ type })),
  };
};

interface Page {
  url: string;
  document?: object;
  stored?: Record<string, string>;
  globals?: object;
}

const page = ({ url, document = emptyDocument, stored = {}, globals = {} }: Page) => {
  (globalThis as any).window = { location: { href: url }, ...globals };
  (globalThis as any).document = document;
  (globalThis as any).localStorage = storage(stored);
};

/** Runs the data source, then one polling period: enough for elements that are already drawn. */
const run = () => {
  ecwidDataSource();
  tick();
};

const GUMMIES_EVENT = {
  id: "211",
  total: 11.98,
  tax: 0,
  shipping: 6.99,
  city: "N/A",
  state: "N/A",
  country: "USA",
  currency: "USD",
  items: [
    {
      orderId: "211",
      sku: "810078836278",
      name: "3Chi Comfortably Numb D8/CBN Gummies",
      category: "N/A",
      unitPrice: 4.99,
      quantity: 1,
      currency: "USD",
    },
  ],
};

/** What the page alone gives: no tax, no shipping, no SKU. */
const GUMMIES_EVENT_FROM_PAGE = {
  ...GUMMIES_EVENT,
  shipping: 0,
  items: [{ ...GUMMIES_EVENT.items[0], sku: "N/A" }],
};

describe("the confirmation page after a full load", () => {
  test("a confirmation page with the stored order sends the order", () => {
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
    });
    run();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("the buyer's email and IP address in the stored order are not sent", () => {
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
    });
    run();

    const sent = JSON.stringify(notifications);
    expect(sent).not.toContain(BUYER_EMAIL);
    expect(sent).not.toContain(BUYER_IP_ADDRESS);
    expect(sent).not.toContain("Louisville");
  });

  test("the old storefront URL (/orderConfirmation) is read too", () => {
    page({
      url: "https://shop.example/store#!/~/orderConfirmation",
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
    });
    run();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("a page still drawing is read once the order appears", () => {
    page({ url: CONFIRMATION_URL, stored: { [STORED_ORDER_KEY]: storedOrderResult() } });
    run();
    expect(notifications).toEqual([]);

    (globalThis as any).document = confirmationElements();
    tick();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("an order number with the store's prefix is matched and sent as shown", () => {
    const prefixed = { ...storedOrder, vendorOrderNumber: "PL-211" };
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements({ orderNumber: "Order #PL-211" }),
      stored: { [STORED_ORDER_KEY]: storedOrderResult(prefixed) },
    });
    run();

    expect(transactions()[0]?.id).toBe("PL-211");
    expect(transactions()[0]?.items[0].orderId).toBe("PL-211");
  });

  test("an item with no SKU is sent under its product id, and a missing quantity as 1", () => {
    const order = { ...storedOrder, items: [{ productId: 707277717, name: "Gummies", price: 4.99 }] };
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult(order) },
    });
    run();

    expect(transactions()[0]?.items).toEqual([
      {
        orderId: "211",
        sku: "707277717",
        name: "Gummies",
        category: "N/A",
        unitPrice: 4.99,
        quantity: 1,
        currency: "USD",
      },
    ]);
  });
});

describe("the page as the fallback for the stored order", () => {
  const sendsFromPage = (stored: Record<string, string>) => {
    page({ url: CONFIRMATION_URL, document: confirmationElements(), stored });
    run();

    expect(transactions()).toEqual([GUMMIES_EVENT_FROM_PAGE]);
  };

  test("no stored order", () => sendsFromPage({}));

  test("the stored order is an earlier order, not the one on the page", () =>
    sendsFromPage({
      [STORED_ORDER_KEY]: storedOrderResult({ ...storedOrder, orderNumber: 210, vendorOrderNumber: "210" }),
    }));

  test("the stored entry is not JSON", () => sendsFromPage({ [STORED_ORDER_KEY]: "not json" }));

  test("the stored order has no items", () =>
    sendsFromPage({ [STORED_ORDER_KEY]: storedOrderResult({ ...storedOrder, items: [] }) }));

  test("the stored order has no total", () =>
    sendsFromPage({ [STORED_ORDER_KEY]: storedOrderResult({ ...storedOrder, total: undefined }) }));

  test("storage is blocked", () => {
    page({ url: CONFIRMATION_URL, document: confirmationElements() });
    (globalThis as any).localStorage = {
      get length(): number {
        throw new Error("The operation is insecure.");
      },
    };
    run();

    expect(transactions()).toEqual([GUMMIES_EVENT_FROM_PAGE]);
  });

  test("every item row is sent, at its unit price, and the totals row is not an item", () => {
    const rows = [
      { title: "3Chi Comfortably Numb D8/CBN Gummies", count: "× 2", price: "$9.98" },
      { title: "Delta 8 Vape Cartridge", count: "× 1", price: "$1,024.50" },
    ];
    page({ url: CONFIRMATION_URL, document: confirmationElements({ total: "$1,041.47", rows }) });
    run();

    expect(transactions()[0]?.total).toBe(1041.47);
    expect(transactions()[0]?.items).toEqual([
      { ...GUMMIES_EVENT_FROM_PAGE.items[0], unitPrice: 4.99, quantity: 2 },
      { ...GUMMIES_EVENT_FROM_PAGE.items[0], name: "Delta 8 Vape Cartridge", unitPrice: 1024.5, quantity: 1 },
    ]);
  });
});

describe("the confirmation page shown without a reload", () => {
  test("the store showing its confirmation page sends the order", () => {
    const { api, showPage } = ecwidApi();
    page({ url: CART_URL, stored: { [STORED_ORDER_KEY]: storedOrderResult() }, globals: { Ecwid: api } });
    run();
    showPage("CART");
    showPage("CHECKOUT_PAYMENT_DETAILS");
    tick();
    expect(notifications).toEqual([]);

    (globalThis as any).document = confirmationElements();
    showPage("ORDER_CONFIRMATION");
    tick();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("the Ecwid API loading after our tag is still listened to", () => {
    const { api, showPage } = ecwidApi();
    page({ url: CART_URL, stored: { [STORED_ORDER_KEY]: storedOrderResult() } });
    run();

    (globalThis as any).window.Ecwid = api;
    tick();
    (globalThis as any).document = confirmationElements();
    showPage("ORDER_CONFIRMATION");
    tick();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("a full load and the store's own page event for the same order send it once", () => {
    const { api, showPage } = ecwidApi();
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
      globals: { Ecwid: api },
    });
    run();
    showPage("ORDER_CONFIRMATION");
    tick();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });

  test("a second order in the same visit is sent as well", () => {
    const { api, showPage } = ecwidApi();
    page({ url: CART_URL, document: confirmationElements(), globals: { Ecwid: api } });
    run();
    showPage("ORDER_CONFIRMATION");
    tick();

    (globalThis as any).document = confirmationElements({ orderNumber: "Order #212" });
    showPage("ORDER_CONFIRMATION");
    tick();

    expect(transactions().map((transaction) => transaction?.id)).toEqual(["211", "212"]);
  });
});

describe("pages that send nothing", () => {
  test("a store page that is not the confirmation page", () => {
    const { api, showPage } = ecwidApi();
    page({ url: CART_URL, stored: { [STORED_ORDER_KEY]: storedOrderResult() }, globals: { Ecwid: api } });
    run();
    showPage("CART");
    tick();

    expect(notifications).toEqual([]);
  });

  test("a confirmation page that never draws the order, and the polling stops", () => {
    page({ url: CONFIRMATION_URL, stored: { [STORED_ORDER_KEY]: storedOrderResult() } });
    run();
    now = POLL_TIMEOUT_MS;
    tick();

    expect(notifications).toEqual([]);
    expect(pending.size).toBe(0);
  });

  test("a confirmation page with no order number", () => {
    page({ url: CONFIRMATION_URL, document: confirmationElements({ orderNumber: "" }) });
    run();

    expect(notifications).toEqual([]);
  });

  test("a confirmation page whose total is not a number, with no stored order", () => {
    page({ url: CONFIRMATION_URL, document: confirmationElements({ total: "Free" }) });
    run();

    expect(notifications).toEqual([]);
  });
});

describe("a site that prints the order on window.transactionOrder / transactionItems", () => {
  const printed = {
    transactionOrder: { id: 9001, total: "25.50", tax: "1.50", delivery_fee: "4.00" },
    transactionItems: [{ item_id: 77, item_name: "Tincture", item_category: "CBD", price: "20.00", quantity: "1" }],
  };

  test("the printed order is sent, and the confirmation page is not read as a second order", () => {
    const { api, showPage } = ecwidApi();
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
      globals: { ...printed, Ecwid: api },
    });
    run();
    showPage("ORDER_CONFIRMATION");
    tick();

    expect(transactions()).toHaveLength(1);
    expect(transactions()[0]).toMatchObject({ id: "9001", total: 25.5, tax: 1.5, shipping: 4 });
    expect(transactions()[0]?.items).toMatchObject([
      { orderId: "9001", sku: "77", name: "Tincture", unitPrice: 20, quantity: 1 },
    ]);
  });

  test("with only one of the two printed, the confirmation page is read instead", () => {
    page({
      url: CONFIRMATION_URL,
      document: confirmationElements(),
      stored: { [STORED_ORDER_KEY]: storedOrderResult() },
      globals: { transactionOrder: printed.transactionOrder },
    });
    run();

    expect(transactions()).toEqual([GUMMIES_EVENT]);
  });
});
