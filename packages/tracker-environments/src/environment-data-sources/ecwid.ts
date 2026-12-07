/**
 * Ecwid transaction data source
 * =============================
 *
 * What it does
 *   Sends one MediaJel transaction event for an order placed on an Ecwid store (Ecwid storefront or
 *   Lightspeed "Instant Site").
 *
 * What triggers it
 *   The tag parameter or override `environment=ecwid`. apps/tracker/src/adapters/ecommerce.ts
 *   lazy-loads this file and calls it once per page load.
 *
 * Where the order comes from, first match wins
 *   1. window.transactionOrder / window.transactionItems, on a site whose own snippet prints them.
 *   2. Ecwid's order confirmation page. The page says which order it is ("Order #211"); the details
 *      come from the order Ecwid keeps in the browser (src/ecwid/stored-order.ts), or from the page
 *      itself when that can't be read (src/ecwid/confirmation-page.ts: no tax, shipping or SKU).
 *
 * When the confirmation page is read
 *   - on a page load whose URL is the confirmation page (a shopper coming back from an off-site
 *     payment page lands there with a full load), and
 *   - when the store shows it without a reload (Ecwid's OnPageLoaded event; the store is a
 *     single-page app, so the tag does not run again between cart, checkout and confirmation).
 *
 * When it sends nothing
 *   Any other page; a confirmation page that never shows an order number, a total and an item
 *   within 30 seconds; an order number this page load already reported. A reload or a return visit
 *   is dropped later, by the tracker's own duplicate check (localStorage "<appId>_transaction").
 *
 * Personal data
 *   Ecwid's stored order holds the buyer's email, address and IP address. This file reads the order
 *   number, the amounts and the items only (src/ecwid/types.ts), and sends no city or state.
 *
 * Incident
 *   Until this change the file returned as soon as the two globals in (1) were missing, so the
 *   confirmation page was never read and stores without that snippet recorded no orders at all
 *   (seen on paperandleafco.com, 2026-12-02: 0 transactions with the tag on every page).
 *
 * Changed for stores the page reader already worked for
 *   The page reader ran before only when one of the two globals was set and unreadable. It sent the
 *   order number with its label ("Order #NW37781"), one item, and the order total as that item's
 *   price. It now sends the number alone ("NW37781"), every item, and each item's own price. An
 *   order sent under the old id is not recognised by the duplicate check under the new one.
 *
 * Tests
 *   packages/tracker-environments/test/ecwid-data-source.test.ts (`bun test` from that package).
 */
import logger from "@mediajel/tracker-core/logger";
import observable from "@mediajel/tracker-core/utils/create-events-observable";

import { pollForElement } from "@mediajel/tracker-core/sources/utils/poll-for-element";
import { TransactionCartItem } from "@mediajel/tracker-core/types";
import { tryParseJSONObject } from "@mediajel/tracker-core/utils/try-parse-json";

import {
  CONFIRMATION_ELEMENTS,
  ORDER_CONFIRMATION_PAGE_TYPE,
  isOrderConfirmationUrl,
  readDisplayedOrder,
  readDisplayedOrderNumber,
} from "../ecwid/confirmation-page";
import { onEcwidPageLoaded } from "../ecwid/page-loaded";
import { findStoredOrder } from "../ecwid/stored-order";
import { toTransactionEvent } from "../ecwid/transaction-event";
import { EcwidOrder } from "../ecwid/types";

/**
 * Sends the order a site's own snippet printed on window.transactionOrder / window.transactionItems.
 * Returns whether an order was sent. The mapping is unchanged from before the confirmation page
 * was read.
 */
const reportPrintedOrder = (): boolean => {
  if (!window.transactionOrder || !window.transactionItems) {
    return false;
  }

  try {
    const transaction = tryParseJSONObject(window.transactionOrder);
    const products = tryParseJSONObject(window.transactionItems);

    observable.notify({
      transactionEvent: {
        id: transaction.id.toString(),
        total: parseFloat(transaction.total),
        tax: parseFloat(transaction.tax) || 0,
        shipping: parseFloat(transaction.delivery_fee) || 0,
        city: "N/A",
        state: "N/A",
        country: "USA",
        currency: "USD",
        items: products.map((product) => {
          const { item_id, item_name, item_category, price, quantity } = product;
          return {
            orderId: transaction.id.toString(),
            productId: item_id.toString(),
            sku: item_id.toString(),
            name: (item_name || "N/A").toString(),
            category: (item_category || "N/A").toString(),
            unitPrice: parseFloat(price || 0),
            quantity: parseInt(quantity || 1),
            currency: "USD",
          } as TransactionCartItem;
        }),
      },
    });

    return true;
  } catch (error) {
    logger.info("trackError", JSON.stringify(error), "ECWID IMPLEMENTATION 1");
    return false;
  }
};

/** The order the confirmation page is showing, or null while it shows none we can read. */
const readConfirmedOrder = (): EcwidOrder | null => {
  const orderNumber = readDisplayedOrderNumber();
  if (!orderNumber) return null;

  return findStoredOrder(orderNumber) ?? readDisplayedOrder(orderNumber);
};

const ecwidDataSource = () => {
  if (reportPrintedOrder()) return;

  // Both triggers below can fire for the same confirmation page; an order is reported once.
  const reportedOrderNumbers = new Set<string>();

  const reportConfirmedOrder = (): void => {
    pollForElement(CONFIRMATION_ELEMENTS, () => {
      const order = readConfirmedOrder();
      if (!order || reportedOrderNumbers.has(order.orderNumber)) return;

      reportedOrderNumbers.add(order.orderNumber);
      observable.notify({ transactionEvent: toTransactionEvent(order) });
    });
  };

  if (isOrderConfirmationUrl(window.location.href)) reportConfirmedOrder();

  onEcwidPageLoaded((page) => {
    if (page.type === ORDER_CONFIRMATION_PAGE_TYPE) reportConfirmedOrder();
  });
};

export default ecwidDataSource;
