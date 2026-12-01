import { TrackerCommands } from "@mediajel/tracker-core/snowplow/tracker-commands";
import { ImpressionsMacrosParams } from "@mediajel/tracker-core/types";

/**
 * What an ad impression sends: the ad_impression event and, for LiquidM and Simplifi, the three
 * contexts that go with it. Both tracker versions send the same payloads and differ only in how they
 * hand them to their SDK, so the payloads are built here, once.
 *
 * ! Do not change the order of the contexts, or of an event's fields. The SQL query that shows the
 * ! macros with the link clicks reads the contexts by position.
 */
type Macros = Partial<ImpressionsMacrosParams>;
type SelfDescribing = { schema: string; data: Record<string, unknown> };

/** The DSP an impression's campaign and identities contexts are labelled with. */
export type DspLabel = "LiquidM" | "Simplifi";

export interface Impression {
  event: SelfDescribing;
  contexts: SelfDescribing[];
}

const AD_IMPRESSION = "iglu:com.mediajel.events/ad_impression/jsonschema/1-0-3";

/** An unfilled macro is reported as "N/A". */
const orNA = (value?: string): string => value || "N/A";

/** Where the ad ran. `appId` here is the publisher app's id from the DSP's macro, not the tag's appId. */
const placement = (macros: Macros, lineItem: string) => ({
  advertiserId: orNA(macros.advertiserId),
  advertiserName: orNA(macros.advertiserName),
  insertionOrder: orNA(macros.insertionOrder),
  lineItemId: macros.lineItemId || lineItem,
  creativeId: orNA(macros.creativeId),
  publisherId: orNA(macros.publisherId),
  publisherName: orNA(macros.publisherName),
  siteId: orNA(macros.siteId),
  siteName: orNA(macros.siteName),
  appId: orNA(macros.liquidmAppId),
  appName: orNA(macros.appName),
  clickId: orNA(macros.clickId),
  maxmindConnectionType: orNA(macros.MAXMIND_CON_TYPE_NAME),
  maxmindGeoIds: orNA(macros.MAXMIND_GEO_IDS),
  maxmindIspId: orNA(macros.MAXMIND_ISP_ID),
});

const advertisingIds = (macros: Macros) => ({
  GAID: orNA(macros.GAID),
  GAID_MD5: orNA(macros.GAID_MD5),
  GAID_SHA1: orNA(macros.GAID_SHA1),
  IDFA: orNA(macros.IDFA),
  IDFA_MD5: orNA(macros.IDFA_MD5),
  IDFA_SHA1: orNA(macros.IDFA_SHA1),
});

/** Client, campaign, identities — in that order. */
const contextsFor = (label: DspLabel, macros: Macros): SelfDescribing[] => [
  { schema: "iglu:com.mediajel.contexts/client/jsonschema/1-0-0", data: { clientId: "loggedinorg-lanchedby" } },
  {
    schema: "iglu:com.mediajel.contexts/campaign/jsonschema/1-0-0",
    data: { campaignOrderId: `${label}_campaign_orders` },
  },
  {
    schema: "iglu:com.mediajel.contexts/identities/jsonschema/1-0-0",
    data: {
      DSP: label,
      ...advertisingIds(macros),
      DSPIDENTIFIER: orNA(macros.DSPIDENTIFIER),
      DEVICEID: orNA(macros.DEVICEID),
    },
  },
];

export const liquidmImpression = (macros: Macros, label: DspLabel): Impression => ({
  event: { schema: AD_IMPRESSION, data: placement(macros, "LiquidM_MAIN") },
  contexts: contextsFor(label, macros),
});

/** Simplifi's event carries the advertising ids itself, as well as in its identities context. */
export const simplifiImpression = (macros: Macros, label: DspLabel): Impression => ({
  event: { schema: AD_IMPRESSION, data: { ...placement(macros, "Simplifi_MAIN"), ...advertisingIds(macros) } },
  contexts: contextsFor(label, macros),
});

/**
 * Mantis sends its event with no contexts, and in sp.js's argument order on both tracker versions,
 * as it always has — so, unlike the other two, the whole handler is the same for both.
 */
export const mantisImpressionHandler =
  (tracker: TrackerCommands) =>
  (macros: Macros): void => {
    const event: SelfDescribing = {
      schema: AD_IMPRESSION,
      data: {
        insertionOrder: orNA(macros.insertionOrder),
        lineItemId: macros.lineItemId || "Mantis_Main",
        creativeId: orNA(macros.creativeId),
        publisherId: orNA(macros.publisherId),
        publisherName: orNA(macros.publisherName),
        clickId: orNA(macros.clickId),
      },
    };

    tracker("trackSelfDescribingEvent", event);
    tracker("enableLinkClickTracking", null, false, false, [event]);
  };
