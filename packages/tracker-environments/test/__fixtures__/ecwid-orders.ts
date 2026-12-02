/**
 * The order an Ecwid store keeps in the browser after checkout, as the Ecwid data source finds it.
 *
 * Taken from a test order on paperandleafco.com (Lightspeed Instant Site, 2026-12-02): order #211,
 * one $4.99 item plus $6.99 shipping. The real entry has about 120 fields per order and 70 per
 * item; the ones kept here are the ones the data source reads, plus the buyer's details (replaced
 * with made-up values) so the tests can show they are never sent.
 */

/** localStorage key Ecwid uses for store 109829026. */
export const STORED_ORDER_KEY = "PSorder__result__109829026PSorderResult";

export const BUYER_EMAIL = "buyer@example.com";
export const BUYER_IP_ADDRESS = "203.0.113.7";

export const storedOrder = {
  id: 677894403,
  orderNumber: 211,
  vendorOrderNumber: "211",
  email: BUYER_EMAIL,
  ipAddress: BUYER_IP_ADDRESS,
  paymentStatus: "ACCEPTED",
  subtotal: 4.99,
  tax: 0,
  total: 11.98,
  usdTotal: 11.98,
  couponDiscount: 0,
  discount: 0,
  items: [
    {
      id: 2363914168,
      productId: 707277717,
      categoryId: 0,
      sku: "810078836278",
      name: "3Chi Comfortably Numb D8/CBN Gummies",
      price: 4.99,
      productPrice: 4.99,
      quantity: 1,
      tax: 0,
      shipping: 6.99,
    },
  ],
  billingPerson: { name: "Test Test", city: "Louisville", stateOrProvinceCode: "KY" },
  shippingOption: { shippingMethodName: "Super Special Shipping", fulfillmentType: "SHIPPING", shippingRate: 6.99 },
};

/** The whole storage entry, as the string Ecwid writes. */
export const storedOrderResult = (order: object = storedOrder): string =>
  JSON.stringify({ confirmation: { order, egoods: [] }, failure: null, expiration: "Wed, 02 Dec 2026 13:28:27 GMT" });
