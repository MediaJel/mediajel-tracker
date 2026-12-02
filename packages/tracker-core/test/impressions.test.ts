/**
 * What an ad impression sends (packages/tracker-core/src/snowplow/impression-payloads.ts, and the v1
 * and v2 handlers that hand it to their SDK).
 *
 * The SQL that shows the macros with the link clicks reads an impression's contexts by position, so
 * their order — and each one's label — is part of the contract. So is one thing that looks like a
 * mistake: on tracker v2 the LiquidM and Simplifi labels are the other way round, as they are on
 * the live tag. Whatever reads those labels expects them that way, so a test holds them there.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import createV1Impressions from "../src/snowplow/v1/impressions";
import createV2Impressions from "../src/snowplow/v2/impressions";

const AD_IMPRESSION = "iglu:com.mediajel.events/ad_impression/jsonschema/1-0-3";
const CONTEXTS_IN_ORDER = [
  "iglu:com.mediajel.contexts/client/jsonschema/1-0-0",
  "iglu:com.mediajel.contexts/campaign/jsonschema/1-0-0",
  "iglu:com.mediajel.contexts/identities/jsonschema/1-0-0",
];
const MACROS = {
  advertiserId: "adv-1",
  lineItemId: "li-1",
  liquidmAppId: "publisher-app",
  clickId: "click-1",
  GAID: "gaid-1",
  DEVICEID: "device-1",
  MAXMIND_GEO_IDS: "geo-1",
};

let calls: any[][];

beforeEach(() => {
  calls = [];
  (globalThis as any).window = { tracker: (...args: unknown[]) => void calls.push(args) };
});

afterEach(() => {
  delete (globalThis as any).window;
});

const v1 = () => createV1Impressions({ appId: "tag" } as any);
const v2 = () => createV2Impressions({ appId: "tag" } as any);
const schemas = (contexts: any[]) => contexts.map((context) => context.schema);

describe("tracker v1 (sp.js): the event and its contexts as separate arguments", () => {
  test("LiquidM sends the impression with its three contexts, then tracks link clicks with all four", () => {
    v1().trackLiquidmImpression(MACROS);
    const [[command, event, contexts], [linkClicks, ...linkClickArgs]] = calls;

    expect(command).toBe("trackSelfDescribingEvent:tag");
    expect(event.schema).toBe(AD_IMPRESSION);
    expect(schemas(contexts)).toEqual(CONTEXTS_IN_ORDER);
    expect(linkClicks).toBe("enableLinkClickTracking:tag");
    expect(linkClickArgs).toEqual([null, false, false, [event, ...contexts]]);
  });

  test("an unfilled macro is N/A, the line item falls back to the DSP's own, and the tag's appId is not the event's", () => {
    v1().trackLiquidmImpression({ liquidmAppId: "publisher-app" });
    const { data } = calls[0][1];

    expect(data.advertiserId).toBe("N/A");
    expect(data.lineItemId).toBe("LiquidM_MAIN");
    expect(data.appId).toBe("publisher-app");
  });

  test("each DSP's contexts carry its own name", () => {
    v1().trackLiquidmImpression(MACROS);
    v1().trackSimplifiImpression(MACROS);
    const labels = [calls[0][2], calls[2][2]].map(([, campaign, identities]) => [
      campaign.data.campaignOrderId,
      identities.data.DSP,
    ]);

    expect(labels).toEqual([
      ["LiquidM_campaign_orders", "LiquidM"],
      ["Simplifi_campaign_orders", "Simplifi"],
    ]);
  });

  test("Simplifi's event carries the advertising ids too, after the placement fields", () => {
    v1().trackSimplifiImpression(MACROS);
    const { data } = calls[0][1];

    expect(data.lineItemId).toBe("li-1");
    expect(Object.keys(data).slice(-6)).toEqual(["GAID", "GAID_MD5", "GAID_SHA1", "IDFA", "IDFA_MD5", "IDFA_SHA1"]);
    expect(data.GAID).toBe("gaid-1");
  });

  test("the identities context carries the device ids", () => {
    v1().trackLiquidmImpression(MACROS);
    const identities = calls[0][2][2].data;

    expect(Object.keys(identities)).toEqual([
      "DSP",
      "GAID",
      "GAID_MD5",
      "GAID_SHA1",
      "IDFA",
      "IDFA_MD5",
      "IDFA_SHA1",
      "DSPIDENTIFIER",
      "DEVICEID",
    ]);
    expect(identities.DEVICEID).toBe("device-1");
  });
});

describe("tracker v2 (cnna.js): the event and its contexts in one options object", () => {
  test("LiquidM sends { event, context }, then tracks link clicks with all four as context", () => {
    v2().trackLiquidmImpression(MACROS);
    const [[command, sent], [linkClicks, linkClickOptions]] = calls;

    expect(command).toBe("trackSelfDescribingEvent:tag");
    expect(Object.keys(sent)).toEqual(["event", "context"]);
    expect(sent.event.schema).toBe(AD_IMPRESSION);
    expect(schemas(sent.context)).toEqual(CONTEXTS_IN_ORDER);
    expect(linkClicks).toBe("enableLinkClickTracking:tag");
    expect(linkClickOptions).toEqual({ context: [sent.event, ...sent.context] });
  });

  // Not what the names suggest, and deliberate: this is what v2 has always sent.
  test("the DSP labels are the other way round from v1", () => {
    v2().trackLiquidmImpression(MACROS);
    v2().trackSimplifiImpression(MACROS);
    const labels = [calls[0][1].context, calls[2][1].context].map(([, campaign, identities]) => [
      campaign.data.campaignOrderId,
      identities.data.DSP,
    ]);

    expect(labels).toEqual([
      ["Simplifi_campaign_orders", "Simplifi"],
      ["LiquidM_campaign_orders", "LiquidM"],
    ]);
  });

  test("the line item still falls back to the DSP's own name", () => {
    v2().trackLiquidmImpression({});
    v2().trackSimplifiImpression({});

    expect([calls[0][1].event.data.lineItemId, calls[2][1].event.data.lineItemId]).toEqual([
      "LiquidM_MAIN",
      "Simplifi_MAIN",
    ]);
  });
});

describe.each([
  ["v1", v1],
  ["v2", v2],
])("Mantis on tracker %s", (_, impressions) => {
  test("sends its event alone, in sp.js argument order, and tracks link clicks with it", () => {
    impressions().trackMantisImpression({ creativeId: "cr-1" });

    const event = {
      schema: AD_IMPRESSION,
      data: {
        insertionOrder: "N/A",
        lineItemId: "Mantis_Main",
        creativeId: "cr-1",
        publisherId: "N/A",
        publisherName: "N/A",
        clickId: "N/A",
      },
    };
    expect(calls).toEqual([
      ["trackSelfDescribingEvent:tag", event],
      ["enableLinkClickTracking:tag", null, false, false, [event]],
    ]);
  });
});
