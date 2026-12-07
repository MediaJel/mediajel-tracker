/**
 * Types for the Ecwid data source (src/environment-data-sources/ecwid.ts).
 *
 * The stored order types list only the fields this tag reads. Ecwid's stored order also holds the
 * buyer's email, name, address and IP address. They are left out on purpose, so no code here can
 * reach them through these types.
 */

/** One line item of the order Ecwid keeps in the browser after checkout. */
export interface EcwidStoredOrderItem {
  sku?: string;
  productId?: number;
  name?: string;
  /** Price of one unit, after options. */
  price?: number;
  quantity?: number;
}

/** The order Ecwid keeps in the browser after checkout, as far as this tag reads it. */
export interface EcwidStoredOrder {
  /** The number the shopper sees ("Order #211"), with the store's prefix and suffix when it has them. */
  vendorOrderNumber?: string;
  /** The same number without prefix or suffix. */
  orderNumber?: number;
  /** Order total, with tax and shipping. */
  total?: number;
  tax?: number;
  items?: EcwidStoredOrderItem[];
  shippingOption?: { shippingRate?: number } | null;
}

/** The value of the browser storage entry Ecwid writes when an order is placed. */
export interface EcwidOrderResult {
  confirmation?: { order?: EcwidStoredOrder | null } | null;
}

/** One line item of an order, in the shape both readers (stored order, page) produce. */
export interface EcwidOrderLine {
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

/** An order as this data source reports it, whichever reader it came from. */
export interface EcwidOrder {
  orderNumber: string;
  total: number;
  tax: number;
  shipping: number;
  lines: EcwidOrderLine[];
}

/** What Ecwid passes to an OnPageLoaded listener, as far as this tag reads it. */
export interface EcwidPage {
  type?: string;
}
