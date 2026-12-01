import { commandsFor } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { CreateSnowplowTrackerInput, SnowplowTrackerEcommerceEvents } from "@mediajel/tracker-core/snowplow/types";

const createSnowplowV1TrackerEcommerceEventsHandlers = (
  input: CreateSnowplowTrackerInput,
): SnowplowTrackerEcommerceEvents => {
  const { appId, retailId, environment } = input;
  // This tag's own tracker: an order it reports is recorded once, under this tag alone.
  const tracker = commandsFor(appId);

  return {
    trackTransaction: (input) => {
      tracker(
        `addTrans`,
        input.id,
        input.affiliateId || (retailId ?? appId),
        input.total,
        input.tax,
        input.shipping,
        input.city,
        input.state,
        input.country,
        input.currency,
        [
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
      );

      input.items.forEach((item) => {
        tracker(`addItem`, input.id, item.sku, item.name, item.category, item.unitPrice, item.quantity, input.currency);
      });
      tracker(`trackTrans`);
    },
    trackAddToCart: (input) => {
      tracker("trackAddToCart", input.sku, input.name, input.category, input.unitPrice, input.quantity, input.currency);
    },
    trackRemoveFromCart: (input) => {
      tracker(
        "trackRemoveFromCart",
        input.sku,
        input.name,
        input.category,
        input.unitPrice,
        input.quantity,
        input.currency,
      );
    },
  };
};

export default createSnowplowV1TrackerEcommerceEventsHandlers;
