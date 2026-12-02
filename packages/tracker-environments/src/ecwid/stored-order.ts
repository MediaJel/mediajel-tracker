import { UNKNOWN } from "./constants";
import { EcwidOrder, EcwidOrderLine, EcwidOrderResult, EcwidStoredOrder, EcwidStoredOrderItem } from "./types";

/**
 * Ecwid keeps the order it has just placed in localStorage, under one entry per store:
 * "PSorder__result__<store id>PSorderResult". The entry is replaced by the next order and expires
 * after about half a day.
 */
const ORDER_RESULT_KEY = /^PSorder__result__\d+PSorderResult$/;

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const parseOrderResult = (raw: string | null): EcwidOrderResult | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    // The shape is Ecwid's, not ours: every field is optional in the type and checked before use.
    return isRecord(parsed) ? (parsed as EcwidOrderResult) : null;
  } catch {
    return null;
  }
};

const listStoredOrders = (): EcwidStoredOrder[] => {
  const orders: EcwidStoredOrder[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key || !ORDER_RESULT_KEY.test(key)) continue;
    const order = parseOrderResult(localStorage.getItem(key))?.confirmation?.order;
    if (order) orders.push(order);
  }
  return orders;
};

/** The numbers a shopper may see for this order: with the store's prefix and suffix, and without. */
const orderNumbersOf = (order: EcwidStoredOrder): string[] =>
  [order.vendorOrderNumber, order.orderNumber].filter((number) => number != null).map(String);

const toOrderLine = (item: EcwidStoredOrderItem): EcwidOrderLine => ({
  sku: (item.sku || item.productId || UNKNOWN).toString(),
  name: item.name || UNKNOWN,
  unitPrice: isFiniteNumber(item.price) ? item.price : 0,
  quantity: isFiniteNumber(item.quantity) && item.quantity >= 1 ? Math.floor(item.quantity) : 1,
});

const toOrder = (orderNumber: string, order: EcwidStoredOrder): EcwidOrder | null => {
  // An order without a total or without items is not sent: it would claim the order number in the
  // tracker's duplicate check and block a correct send from the page reader.
  if (!isFiniteNumber(order.total) || !Array.isArray(order.items) || order.items.length === 0) return null;

  return {
    orderNumber,
    total: order.total,
    tax: isFiniteNumber(order.tax) ? order.tax : 0,
    shipping: isFiniteNumber(order.shippingOption?.shippingRate) ? order.shippingOption.shippingRate : 0,
    lines: order.items.map(toOrderLine),
  };
};

/**
 * Returns the order Ecwid stored in this browser under the given order number, or null when there
 * is none, it is another order, or it can't be read (storage blocked, entry malformed).
 *
 * The caller passes the number the confirmation page shows, so an older order still in storage is
 * never reported as the one the shopper just placed.
 */
export const findStoredOrder = (orderNumber: string): EcwidOrder | null => {
  try {
    const order = listStoredOrders().find((stored) => orderNumbersOf(stored).includes(orderNumber));
    return order ? toOrder(orderNumber, order) : null;
  } catch {
    return null;
  }
};
