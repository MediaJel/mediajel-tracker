import { TransactionCartItem, TransactionEvent } from "@mediajel/tracker-core/types";

import { UNKNOWN } from "./constants";
import { EcwidOrder } from "./types";

// Neither Ecwid's stored order nor its confirmation page names a currency or a category, and the
// buyer's address is deliberately not read. These are the values this data source has always sent.
const CURRENCY = "USD";
const COUNTRY = "USA";

/** Turns an Ecwid order into the transaction event the tracker sends, one item per order line. */
export const toTransactionEvent = (order: EcwidOrder): TransactionEvent => ({
  id: order.orderNumber,
  total: order.total,
  tax: order.tax,
  shipping: order.shipping,
  city: UNKNOWN,
  state: UNKNOWN,
  country: COUNTRY,
  currency: CURRENCY,
  items: order.lines.map(
    (line): TransactionCartItem => ({
      orderId: order.orderNumber,
      sku: line.sku,
      name: line.name,
      category: UNKNOWN,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
      currency: CURRENCY,
    }),
  ),
});
