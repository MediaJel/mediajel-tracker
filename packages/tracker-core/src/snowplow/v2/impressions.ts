import {
  Impression,
  liquidmImpression,
  mantisImpressionHandler,
  simplifiImpression,
} from "@mediajel/tracker-core/snowplow/impression-payloads";
import { commandsFor } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { CreateSnowplowTrackerInput, SnowplowTrackerImpressionEvents } from "@mediajel/tracker-core/snowplow/types";

const createSnowplowV2TrackerImpressionEventsHandlers = ({
  appId,
}: CreateSnowplowTrackerInput): SnowplowTrackerImpressionEvents => {
  // This tag's own tracker: its impression and its link-click tracking belong to no other tag on the page.
  const tracker = commandsFor(appId);

  // cnna.js takes the event and its contexts as one options object.
  const send = ({ event, contexts }: Impression): void => {
    tracker("trackSelfDescribingEvent", { event, context: contexts });
    tracker("enableLinkClickTracking", { context: [event, ...contexts] }); // Do not change the order of the array
  };

  return {
    // On this tracker version the two DSPs have always been labelled the other way round — LiquidM's
    // contexts say Simplifi and Simplifi's say LiquidM — on the live tag too. Reports read the label,
    // so it stays as it is until someone decides to change what they show.
    trackLiquidmImpression: (macros) => send(liquidmImpression(macros, "Simplifi")),
    trackMantisImpression: mantisImpressionHandler(tracker),
    trackSimplifiImpression: (macros) => send(simplifiImpression(macros, "LiquidM")),
  };
};

export default createSnowplowV2TrackerImpressionEventsHandlers;
