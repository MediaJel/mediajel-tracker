import logger, { isLoggingEnabled, setLoggingEnabled } from "@mediajel/tracker-core/logger";

import { beginClickIds } from "@mediajel/tracker-core/google-click-ids/load";
import { QueryStringContext } from "@mediajel/tracker-core/types";
import { getAppIdTags } from "@mediajel/tracker-core/utils/get-appId-tags";
import getContext from "@mediajel/tracker-core/utils/get-context";
import { getCustomTags } from "@mediajel/tracker-core/utils/get-custom-tags";
import { overridesFor } from "@mediajel/tracker-core/utils/overrides";
import isUsPrivacyOptOut from "@mediajel/tracker-core/utils/privacy-opt-out";
import { applyOverrides } from "@mediajel/tracker-core/utils/resolve-overrides";
import { createRetailId } from "@mediajel/tracker-core/utils/retail-id-parser";

(async (): Promise<void> => {
  try {
    const context: QueryStringContext = getContext();

    // US privacy opt-out gate — honor GPC / DNT before any tracking or network activity.
    // (getContext() above only parses the script URL — no network/cookies — so it's safe first.)
    // Lives in the tag so every embedding site inherits it. Hard no-track: we return before
    // loading adapters, Snowplow, custom tags, or appId tags — no events, no cookies.
    if (isUsPrivacyOptOut()) {
      logger.debug("US privacy opt-out detected (GPC/DNT). Tracker will not initialize.");
      return;
    }

    // Google Ads click-ID persistence starts before the tag waits on anything: its runtime starts downloading, and a
    // redirect the landing page starts from script waits briefly for it (google-click-ids/load.ts). So a landing page
    // that sends the visitor on straight away (a redirect, a meta refresh, a button tapped at once) still passes the ad
    // click along. It sees only the window.overrides set before the tag; custom tags' apply from start()/stop() below.
    const clickIds = beginClickIds({ ...context, ...overridesFor(context, window.overrides) });

    await getCustomTags();
    await getAppIdTags(context.appId);

    // Custom tags may set window.overrides, so they are read again now.
    const { context: modifiedContext, removed, skipped } = applyOverrides(window.overrides, context);

    // Re-apply the logging flag now that window.overrides are merged, so logs can be
    // toggled per-appId via overrides too. The query-string value is already live from
    // logger module-init (earliest point); this only changes things when an override
    // sets `logs`. Opt-out default: logging stays on unless explicitly "false".
    setLoggingEnabled(modifiedContext.logs !== "false");

    // Said only now, so a tag whose overrides turn logging off stays silent about these too.
    if (removed.length > 0) {
      logger.debug(`Disabled by disabledParams for appId: ${modifiedContext.appId}: ${removed.join(", ")}`);
    }
    if (skipped.length > 0) {
      logger.debug(
        `Not disabled for appId: ${modifiedContext.appId} (required by the tag, or not set on it): ${skipped.join(", ")}`,
      );
    }

    if (modifiedContext.enable === "false") {
      clickIds.stop();
      logger.debug("Tag has been disabled. Reach out to your pixel provider for more information.");
      return;
    }

    logger.debug("MJ Tag Context", modifiedContext);
    logger.debug("Integrations In Progress");

    // Validations
    if (!modifiedContext.appId) throw new Error("appId is required");
    if (modifiedContext.debug && modifiedContext.debug === "true" && isLoggingEnabled()) {
      // Debug-only datasource logging is dynamically imported so it splits into its own chunk
      // and stays out of the always-loaded index.js.
      const { datasourceLogger } = await import("@mediajel/tracker-core/utils/datasource-logger");
      datasourceLogger();
    }

    window.parseRetailId = createRetailId;

    // Keep any Google Ads click ID this page carries (see google-click-ids); its runtime is a chunk loaded only where it runs.
    clickIds.start(modifiedContext);

    await import("src/adapters").then(({ default: load }) => load(modifiedContext));
  } catch (err) {
    const clientError = `An error has occured, please contact your pixel provider: `;
    console.error(clientError + (err instanceof Error ? err.message : String(err)));
  }
})();
