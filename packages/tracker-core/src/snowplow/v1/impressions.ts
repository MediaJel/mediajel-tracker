import {
  Impression,
  liquidmImpression,
  mantisImpressionHandler,
  simplifiImpression,
} from "@mediajel/tracker-core/snowplow/impression-payloads";
import { commandsFor } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { CreateSnowplowTrackerInput, SnowplowTrackerImpressionEvents } from "@mediajel/tracker-core/snowplow/types";

const createSnowplowV1TrackerImpressionEventsHandlers = ({
  appId,
}: CreateSnowplowTrackerInput): SnowplowTrackerImpressionEvents => {
  // This tag's own tracker: its impression and its link-click tracking belong to no other tag on the page.
  const tracker = commandsFor(appId);

  // sp.js takes the event and its contexts as separate arguments.
  const send = ({ event, contexts }: Impression): void => {
    tracker("trackSelfDescribingEvent", event, contexts);
    tracker("enableLinkClickTracking", null, false, false, [event, ...contexts]); // Do not change the order of the array
  };

  return {
    trackLiquidmImpression: (macros) => send(liquidmImpression(macros, "LiquidM")),
    trackMantisImpression: mantisImpressionHandler(tracker),
    trackSimplifiImpression: (macros) => send(simplifiImpression(macros, "Simplifi")),
  };
};

export default createSnowplowV1TrackerImpressionEventsHandlers;
