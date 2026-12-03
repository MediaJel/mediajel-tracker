import { queryEl, queryText } from "@mediajel/tracker-core/utils/safe-dom";

import { UNKNOWN } from "./constants";
import { EcwidOrder, EcwidOrderLine } from "./types";

/** The elements of Ecwid's order confirmation ("thank you") page this tag reads. */
const SELECTORS = {
  orderNumber: ".ec-confirmation__number.ec-header-h5",
  orderTotal: ".ec-confirmation__order-confirmation-total",
  itemRow: ".ec-cart-item",
  itemTitle: ".ec-cart-item__title",
  itemCount: ".ec-cart-item__count-inner",
  itemPrice: ".ec-cart-item__price-inner",
};

/** Present once the confirmation page has drawn the order and its items. */
export const CONFIRMATION_ELEMENTS = [
  SELECTORS.orderNumber,
  SELECTORS.orderTotal,
  SELECTORS.itemTitle,
  SELECTORS.itemCount,
];

/** Ecwid's name for the confirmation page in its OnPageLoaded event. */
export const ORDER_CONFIRMATION_PAGE_TYPE = "ORDER_CONFIRMATION";

/** Old storefronts use /orderConfirmation, Instant Site stores /checkout/order-confirmation. */
const ORDER_CONFIRMATION_URL = /\/order-?confirmation/i;

export const isOrderConfirmationUrl = (url: string): boolean => ORDER_CONFIRMATION_URL.test(url);

/** "$1,234.50" → 1234.5. NaN when the text holds no number. */
const parseAmount = (text: string): number => parseFloat(text.replace(/[^0-9.]/g, ""));

/** "× 2" → 2. 1 when the text holds no number. */
const parseQuantity = (text: string): number => parseInt(text.replace(/\D/g, ""), 10) || 1;

/** The order number the page shows: "Order #211" → "211". Empty when the page shows none. */
export const readDisplayedOrderNumber = (): string => {
  const afterHash = queryText(SELECTORS.orderNumber).split("#").pop() ?? "";
  return afterHash.trim().split(/\s+/).pop() ?? "";
};

const readOrderLine = (row: Element): EcwidOrderLine => {
  const quantity = parseQuantity(queryText(SELECTORS.itemCount, "", row));
  // The page shows one price per row for the whole row (2 × $4.99 shows $9.98), so divide it back.
  const rowPrice = parseAmount(queryText(SELECTORS.itemPrice, "", row)) || 0;

  return {
    sku: UNKNOWN, // the page shows no SKU
    name: queryText(SELECTORS.itemTitle, UNKNOWN, row),
    unitPrice: rowPrice / quantity,
    quantity,
  };
};

/** Item rows only: the same class is also used for the totals row, which has no title. */
const findItemRows = (): Element[] =>
  Array.from(document.querySelectorAll(SELECTORS.itemRow)).filter((row) => queryEl(SELECTORS.itemTitle, row) !== null);

/**
 * Reads the order off the confirmation page. This is the fallback for a browser where Ecwid's
 * stored order can't be read: the page shows no tax, shipping or SKU, so those are sent empty.
 * Returns null when the page shows no total or no items, so a half-drawn page sends nothing.
 */
export const readDisplayedOrder = (orderNumber: string): EcwidOrder | null => {
  const total = parseAmount(queryText(SELECTORS.orderTotal));
  const lines = findItemRows().map(readOrderLine);
  if (Number.isNaN(total) || lines.length === 0) return null;

  return { orderNumber, total, tax: 0, shipping: 0, lines };
};
