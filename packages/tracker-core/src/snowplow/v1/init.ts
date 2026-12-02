import { isNonSensitiveFormField } from "@mediajel/tracker-core/snowplow/form-pii-filter";
import logger from "@mediajel/tracker-core/logger";
import { commandsFor } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { SnowplowTrackerInitializeInput } from "@mediajel/tracker-core/snowplow/types";

export const initialize = ({ appId, collector, event, sdkUrl }: SnowplowTrackerInitializeInput) => {
  logger.debug(`SDK URL: ${sdkUrl}`);
  // Loading tracker with the snowplow tag by fetching our sp.js file
  // Creates a global function called "tracker" which we use to access the Snowplow Tracker
  (function (e, o, n, t, a, c?: any, i?: any) {
    if (!e[a]) {
      e.GlobalSnowplowNamespace = e.GlobalSnowplowNamespace || [];
      e.GlobalSnowplowNamespace.push(a);
      e[a] = function () {
        (e[a].q = e[a].q || []).push(arguments);
      };
      e[a].q = e[a].q || [];
      c = o.createElement(n);
      i = o.getElementsByTagName(n)[0];
      c.async = 1;
      c.src = t;
      i.parentNode.insertBefore(c, i);
    }
  })(window, document, "script", "//dm2q9qfzyjfox.cloudfront.net/sp.js", "tracker");

  // Creates the tracker with the appId and sends events to collector url
  window.tracker("newTracker", appId, `${collector}`, {
    appId: appId,
    postPath: "/analytics/track",
    discoverRootDomain: true,
    stateStorageStrategy: "cookieAndLocalStorage",
    cookieSameSite: "Lax",
    // Privacy-compliant posture: first-party Secure cookies, and honor Do Not Track at the SDK
    // level too. The tag's edge gate (isUsPrivacyOptOut) already hard-exits on GPC/DNT before the
    // tracker loads; respectDoNotTrack is a second, SDK-level guard so DNT is still honored on any
    // path that reaches the Snowplow tracker.
    cookieSecure: true,
    respectDoNotTrack: true,
    eventMethod: "post",
  });

  // Second tracker for new pipeline collector.
  // Disabled: intended for testing the new pipeline collector, so events are not
  // double-sent in normal operation. The commands below name this tag's tracker, so a second
  // tracker would have to be named in them too before it received anything.
  // window.tracker("newTracker", appId, process.env.COLLECTOR_URL, {
  //   appId: appId,
  //   postPath: "/analytics/track",
  //   discoverRootDomain: true,
  //   stateStorageStrategy: "cookieAndLocalStorage",
  //   cookieSameSite: "Lax",
  //   cookieSecure: true,
  //   respectDoNotTrack: true,
  //   eventMethod: "post",
  // });

  // Everything from here on is for this tag's tracker only (see tracker-commands.ts).
  const tracker = commandsFor(appId);

  tracker("enableActivityTracking", 30, 10);
  tracker("trackPageView");
  // Exclude PII/sensitive fields (email, password, phone, payment…) from form capture.
  tracker("enableFormTracking", { fields: { filter: isNonSensitiveFormField } });

  /**
   * !IMPORTANT: We are disabling this as to not override Link click config for the impression pixel.
   * Enabling this for impressions will cause click tracking to break
   */
  if (event !== "impression") {
    tracker("enableLinkClickTracking");
  }
};
