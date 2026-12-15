import logger from "@mediajel/tracker-core/logger";
import { createSnowplowTracker } from "@mediajel/tracker-core/snowplow";
import {
  applyExtensions,
  withSnowplowSegmentsExtension,
  withDeduplicationExtension,
} from "@mediajel/tracker-core/snowplow/extensions";
import withEnsureBasketItemsOrderId from "@mediajel/tracker-core/snowplow/extensions/ensure-basket-items-order-id";
import withRegisterThirdPartyTagsExtension from "@mediajel/tracker-core/snowplow/extensions/register-third-party-tags";
import { exposeToPage } from "@mediajel/tracker-core/snowplow/page-api";
import { QueryStringContext } from "@mediajel/tracker-core/types";
import { announceTag } from "@mediajel/tracker-core/utils/announce";
import { parsePlugins } from "@mediajel/tracker-core/utils/parse-plugins";

const loadAdapters = async (context: QueryStringContext): Promise<void> => {
  const plugins = parsePlugins(context);
  const data = "default"; // Test CI, remove this later
  logger.debug("Adapter Context", context);
  const snowplow = await createSnowplowTracker(context);

  // Apply extensions to the tracker
  const tracker = applyExtensions(snowplow, [
    withDeduplicationExtension,
    withEnsureBasketItemsOrderId,
    withRegisterThirdPartyTagsExtension,
    withSnowplowSegmentsExtension,
    // The ad plugins are imported by their own files, not the extensions index this module already
    // imports: an import() of a module that is in the bundle anyway is not split, and both plugins
    // (with the gtag loader) would ship to every page. Each is now a chunk only its plugin= loads.
    plugins.includes("googleAds") &&
      (await import("@mediajel/tracker-core/snowplow/extensions/google-ads").then(
        ({ default: withGoogleAds }) => withGoogleAds,
      )),
    plugins.includes("bingAds") &&
      (await import("@mediajel/tracker-core/snowplow/extensions/bing-ads").then(
        ({ default: withBingAds }) => withBingAds,
      )),
  ]);

  // window.trackTrans, trackSignUp, addToCart and removeFromCart: one set per page, joined by every tag.
  exposeToPage(tracker);
  announceTag(context, "running");

  switch (context.event) {
    case "transaction":
      import("./ecommerce").then(({ default: load }): Promise<void> => load(tracker));
      break;
    case "impression":
      import("./impressions").then(({ default: load }): Promise<void> => load(tracker));
      break;
    case "signup":
      tracker.trackSignup(context);
      break;
    default:
      if (!context.environment) {
        logger.warn("No event/environment specified, Only pageview is active");
        return;
      }
      import("./ecommerce").then(({ default: load }): Promise<void> => load(tracker));
      logger.warn(`No event specified, Loading ${context.environment}`);
  }
};

export default loadAdapters;
