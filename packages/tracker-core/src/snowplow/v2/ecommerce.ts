import { commandsFor } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { CreateSnowplowTrackerInput, SnowplowTrackerEcommerceEvents } from "@mediajel/tracker-core/snowplow/types";

const createSnowplowV2TrackerEcommerceEventsHandlers = (
  input: CreateSnowplowTrackerInput,
): SnowplowTrackerEcommerceEvents => {
  const { appId, retailId, environment } = input;
  // This tag's own tracker: an order it reports is recorded once, under this tag alone.
  const tracker = commandsFor(appId);

  return {
    trackTransaction(input) {
      tracker(`addTrans`, {
        orderId: input.id,
        affiliation: input.affiliateId || (retailId ?? appId),
        total: input.total,
        tax: input.tax,
        shipping: input.shipping,
        city: input.city,
        state: input.state,
        country: input.country,
        currency: input.currency,
        context: [
          {
            schema: "iglu:com.mediajel.events/enhanced_transaction/jsonschema/1-0-1",
            data: {
              cart: environment,
              transaction_ids: input.alternativeTransactionIds,
              discount: input.discount,
              coupon_code: input.couponCode,
              test: input.test,
            },
          },
        ],
      });

      input.items.forEach((item) => {
        tracker(`addItem`, {
          orderId: item.orderId,
          sku: item.sku,
          name: item.name,
          category: item.category,
          price: item.unitPrice,
          quantity: item.quantity,
          currency: item.currency,
        });
      });

      tracker(`trackTrans`);
    },
    trackAddToCart(input) {
      tracker("trackAddToCart", {
        sku: input.sku,
        name: input.name,
        category: input.category,
        unitPrice: input.unitPrice,
        quantity: input.quantity,
        currency: input.currency,
      });
    },
    trackRemoveFromCart(input) {
      tracker("trackRemoveFromCart", {
        sku: input.sku,
        name: input.name,
        category: input.category,
        unitPrice: input.unitPrice,
        quantity: input.quantity,
        currency: input.currency,
      });
    },
  };
};

export default createSnowplowV2TrackerEcommerceEventsHandlers;
