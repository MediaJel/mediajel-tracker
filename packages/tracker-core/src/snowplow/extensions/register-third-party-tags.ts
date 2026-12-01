import { SnowplowTracker } from "@mediajel/tracker-core/snowplow/types";
import { RegisterThirdPartyTagsInput } from "@mediajel/tracker-core/types";

let thirdPartyTags: RegisterThirdPartyTagsInput = {};

const registerThirdPartyTags = (input: RegisterThirdPartyTagsInput) => {
  thirdPartyTags = input;
};

window.registerThirdPartyTags = registerThirdPartyTags;

const replaceMacros = (tag: string, placeholders: Record<string, string>) =>
  tag.replace(/{\w+}/g, (match) => placeholders[match] || match);

const createElementForTag = (type: string, tagWithMacros: string) => {
  if (type === "script") {
    const script = document.createElement("script");
    script.src = tagWithMacros;
    script.async = true;
    document.body.appendChild(script);
  } else if (type === "image") {
    const img = new Image();
    img.src = tagWithMacros;
    document.body.appendChild(img);
  }
};

// The tags a page registers belong to the page, not to any one MediaJel tag. When one report is
// handed to several tags (page-api.ts), the first fires them and the rest are run through this, so
// the page's tags still fire once per report.
let silenced = false;

export const withoutThirdPartyTags = (run: () => void): void => {
  silenced = true;
  try {
    run();
  } finally {
    silenced = false;
  }
};

const processTags = (tags: Array<{ tag: string; type: string }>, placeholders: Record<string, string>) => {
  if (silenced) return;
  tags?.forEach(({ tag, type }) => {
    const tagWithMacros = replaceMacros(tag, placeholders);
    createElementForTag(type, tagWithMacros);
  });
};

const withRegisterThirdPartyTagsExtension = (snowplow: SnowplowTracker) => {
  const { trackSignup, ecommerce } = snowplow;

  // Sign-ups first, and whether or not there is an ecommerce handler: event=signup and
  // event=impression tags have none, and returning early on that kept their onSignup tags from firing.
  snowplow.trackSignup = (input) => {
    trackSignup(input);
    processTags(thirdPartyTags.onSignup ?? [], {
      "{signup_firstName}": input?.firstName || "null",
      "{signup_lastName}": input?.lastName || "null",
      "{signup_uuid}": input?.uuid || "null",
      "{signup_email}": input?.emailAddress || "null",
      "{signup_address}": input?.address || "null",
      "{signup_city}": input?.city || "null",
      "{signup_state}": input?.state || "null",
      "{signup_phone}": input?.phoneNumber || "null",
      "{signup_advertiser}": input?.advertiser || "null",
    });
  };

  if (!ecommerce) return snowplow;
  const { trackTransaction, trackAddToCart, trackRemoveFromCart } = ecommerce;

  ecommerce.trackTransaction = (input) => {
    trackTransaction(input);
    processTags(thirdPartyTags.onTransaction ?? [], {
      "{transaction_id}": input?.id?.toString() || "null",
      "{transaction_total}": input?.total?.toString() || "0",
      "{transaction_tax}": input?.tax?.toString() || "0",
      "{transaction_shipping}": input?.shipping?.toString() || "0",
      "{transaction_city}": input?.city || "null",
      "{transaction_state}": input?.state || "null",
      "{transaction_country}": input?.country || "null",
      "{transaction_currency}": input?.currency || "null",
      "{transaction_userId}": input?.userId?.toString() || "null",
    });
  };

  ecommerce.trackAddToCart = (input) => {
    trackAddToCart(input);
    processTags(thirdPartyTags.onAddToCart ?? [], {
      "{cart_id}": input?.sku || "null",
      "{cart_name}": input?.name || "null",
      "{cart_category}": input?.category || "null",
      "{cart_unitPrice}": input?.unitPrice?.toString() || "0",
      "{cart_quantity}": input?.quantity?.toString() || "0",
      "{cart_currency}": input?.currency || "null",
      "{cart_userId}": input?.userId?.toString() || "null",
    });
  };

  ecommerce.trackRemoveFromCart = (input) => {
    trackRemoveFromCart(input);
    processTags(thirdPartyTags.onRemoveFromCart ?? [], {
      "{cart_id}": input?.sku || "null",
      "{cart_name}": input?.name || "null",
      "{cart_category}": input?.category || "null",
      "{cart_unitPrice}": input?.unitPrice?.toString() || "0",
      "{cart_quantity}": input?.quantity?.toString() || "0",
      "{cart_currency}": input?.currency || "null",
      "{cart_userId}": input?.userId?.toString() || "null",
    });
  };

  return snowplow;
};

export default withRegisterThirdPartyTagsExtension;
