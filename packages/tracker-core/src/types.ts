export interface CartEvent {
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  quantity: number;
  currency: string;
  userId?: string;
}

export interface TransactionCartItem extends CartEvent {
  orderId: string;
}

export interface TransactionEvent {
  id: string;

  affiliateId?: string;
  total: number;
  tax: number;
  shipping: number;
  city: string;
  state: string;
  country: string;
  currency: string;
  userId?: string;
  discount?: number;
  couponCode?: string;
  alternativeTransactionIds?: string[];
  test?: string;
  items: TransactionCartItem[];
}

export interface EnvironmentEvents {
  addToCartEvent: (cartData: CartEvent) => void;
  removeFromCartEvent: (cartData: CartEvent) => void;
  transactionEvent: (transactionData: TransactionEvent) => void;
}

export interface EventsObservableEvents {
  transactionEvent: TransactionEvent;
  addToCartEvent: CartEvent;
  removeFromCartEvent: CartEvent;
}

export interface ThirdPartyTags {
  type: "image" | "script";
  tag: string;
}

export interface RegisterThirdPartyTagsInput {
  onTransaction?: ThirdPartyTags[];
  onAddToCart?: ThirdPartyTags[];
  onRemoveFromCart?: ThirdPartyTags[];
  onSignup?: ThirdPartyTags[];
}

// Data structure of the tag after parsing
export type TransactionParams = {
  environment: string;
  retailId: string;
};

export type SignupParams = {
  uuid: string;
  firstName: string;
  lastName: string;
  gender: string;
  emailAddress: string;
  hashedEmailAddress: string;
  address: string;
  city: string;
  state: string;
  phoneNumber: string;
  advertiser: string;
  test: string;
};

export interface retailIdentifier {
  id: {
    /**
     * The name of the retail identifier, used to create a URL parameter.
     */
    retailId: string;
    /**
     * An array of CSS selectors or element IDs to poll for the retail identifier.
     * These elements should be present on the page to ensure the retail ID is applied correctly.
     */
    element: string[];
    fn?: () => void;
  }[];
}

export type SnowplowParams = {
  appId: string;
  mediajelAppId?: string;
  environment: string;
  event: "impression" | "transaction" | "signup" | "googleAds";
  test: string;
  version: string;
  tag: string;
};

export type SnowplowPluginParams = {
  debugger: string;
};

export type PluginParams = {
  plugin?: "googleAds" | "bingAds";
  // Accepted as an alias of `plugin` (help-center docs and some override files used this spelling).
  plugins?: string;
};

// Google Ads click-ID persistence switches (see packages/tracker-core/src/google-click-ids). The rest are on unless set to "false".
export type ClickIdParams = {
  // Runs on the rollout list's sites (allowed-sites.ts): "true" turns it on anywhere else, "false" turns it off.
  clickIds: "true" | "false";
  // "false" keeps the click ID out of URLs on this site (address bar and same-site links).
  carryInUrl: "true" | "false";
  // "linker" limits link decoration to the crossDomainSites hosts.
  decorateLinks: "true" | "false" | "linker";
  seedGoogleCookie: "true" | "false";
};

export type GoogleAdsPluginParams = {
  conversionId: string;
  conversionLabel: string;
  value?: number;
  currency?: string;
  transactionId?: string;
  crossDomainSites?: string; // Must be a comma separated string (I.E. "www.example.com,www.example2.com")
} & Pick<SnowplowParams, "environment">;

export type BingAdsPluginParams = {
  tagId: string;
} & Pick<SnowplowParams, "environment">;

export type ImpressionsMacrosParams = {
  advertiserId: string;
  advertiserName: string;
  insertionOrder: string;
  lineItemId: string;
  creativeId: string;
  publisherId: string;
  publisherName: string;
  siteId: string;
  siteName: string;
  liquidmAppId: string;
  appName: string;
  clickId: string;
  GAID: string;
  GAID_MD5: string;
  GAID_SHA1: string;
  IDFA: string;
  IDFA_MD5: string;
  IDFA_SHA1: string;
  DSPIDENTIFIER: string;
  DEVICEID: string;
  MAXMIND_CON_TYPE_NAME: string;
  MAXMIND_GEO_IDS: string;
  MAXMIND_ISP_ID: string;
};

export type LiquidmSegmentParams = {
  s1: string;
  segmentId: string;
};

export type NexxenSegmentParams = {
  //* Parameter used for identifying the nexxen beacon for visitor tracking & conversion tracking (Legacy)
  s2: string;
  // * Parameter used for identifyin the nexxen beacon for visitor tracking
  "s2.pv": string;
  // * Parameter used for identifying the nexxen beacon for conversion tracking
  "s2.tr": string;
};

export type DstillerySegmentParams = {
  // Site Visitor NC
  "s3.pv": string;
  // Purchase NC
  "s3.tr": string;
};

export type enableTagParam = {
  enable: "true" | "false";
};

// Controls whether the tracker emits any console output. Opt-out: logging is on
// unless `logs=false` is set. See src/shared/logger.ts.
export type LoggingParam = {
  logs: "true" | "false";
};

export type SegmentParams = LiquidmSegmentParams & NexxenSegmentParams & DstillerySegmentParams;

export type DatasourceTrackerParam = {
  debug: string;
};

// Names of the params to take out of the tag's context, comma-separated. Meant for an override, to
// switch off something the tag's own URL asks for; it is read from the merged context, so it works
// from the tag's URL too. See utils/resolve-overrides.ts.
export type DisabledParamsParam = {
  disabledParams: string;
};

export type QueryStringParams = Partial<TransactionParams> &
  Partial<SignupParams> &
  Partial<SnowplowPluginParams> &
  Partial<ImpressionsMacrosParams> &
  Partial<PluginParams> &
  GoogleAdsPluginParams &
  BingAdsPluginParams &
  SnowplowParams &
  SegmentParams &
  enableTagParam &
  Partial<LoggingParam> &
  Partial<ClickIdParams> &
  Partial<DisabledParamsParam> &
  DatasourceTrackerParam & { sdkUrl: string };

// Params available to the tag's query string
export type QueryStringContext = QueryStringParams & { collector: string };

// The context values an override sets for one tag
export type ContextOverrides = Partial<QueryStringContext>;

// What `window.overrides` can hold: one tag's overrides (flat), an object keyed by appId, or the
// legacy array of entries matched on `appId` or `tag`. See utils/resolve-overrides.ts.
export type WindowOverrides = ContextOverrides | Record<string, ContextOverrides> | ContextOverrides[];

export interface Window {
  trackTrans: (input: TransactionEvent) => void;
}
