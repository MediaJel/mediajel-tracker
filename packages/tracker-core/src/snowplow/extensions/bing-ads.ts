import logger from "@mediajel/tracker-core/logger";
import { createSegments, DstillerySegmentBuilderInput, NexxenSegmentBuilderInput } from "@mediajel/tracker-core/segment-builder";
import { SnowplowTracker } from "@mediajel/tracker-core/snowplow/types";
import { QueryStringContext } from "@mediajel/tracker-core/types";

const setupExtension = (context: QueryStringContext): void => {
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.innerHTML = `(function(w,d,t,r,u){var f,n,i;w[u]=w[u]||[],f=function(){var o={ti:${context.tagId}};o.q=w[u],w[u]=new UET(o),w[u].push("pageLoad")},n=d.createElement(t),n.src=r,n.async=1,n.onload=n.onreadystatechange=function(){var s=this.readyState;s&&s!=="loaded"&&s!=="complete"||(f(),n.onload=n.onreadystatechange=null)},i=d.getElementsByTagName(t)[0],i.parentNode.insertBefore(n,i)})(window,document,"script","//bat.bing.com/bat.js","uetq");`;
  document.head.appendChild(script);

  window.uetq = window.uetq || [];
};

/**
 * This extension will send Bing Ads conversion events when a transaction is tracked
 */

const withSnowplowBingAdsExtension = (snowplow: SnowplowTracker) => {
  // Without it the UET loader would be added with `ti:undefined`; leave the tracker as it is rather than load Bing half-configured.
  if (!snowplow.context.tagId) {
    logger.warn("Tag ID is required for Bing Ads");
    return snowplow;
  }

  setupExtension(snowplow.context);

  if (!snowplow.ecommerce) return snowplow;

  // Original trackTransaction method
  const trackTransaction = snowplow.ecommerce.trackTransaction;

  //* Override the trackTransaction method
  snowplow.ecommerce!.trackTransaction = (input) => {
    trackTransaction(input);

    logger.info(`🚀🚀🚀 Bing Ads Extension Transaction Event`, {
      transaction_id: input.id,
      ecomm_prodid: input.items.map((item) => item.sku),
      ecomm_pagetype: "purchase",
      ecomm_totalvalue: input.total,
      revenue_value: input.total,
      currency: "USD",
      items: input.items.map((item) => ({
        id: item.sku,
        quantity: item.quantity,
        price: item.unitPrice,
      })),
    });

    window.uetq?.push("event", "purchase", {
      transaction_id: input.id,
      ecomm_prodid: input.items.map((item) => item.sku),
      ecomm_pagetype: "purchase",
      ecomm_totalvalue: input.total,
      revenue_value: input.total,
      currency: "USD",
      items: input.items.map((item) => ({
        id: item.sku,
        quantity: item.quantity,
        price: item.unitPrice,
      })),
    });
  };
  return snowplow;
};

export default withSnowplowBingAdsExtension;
