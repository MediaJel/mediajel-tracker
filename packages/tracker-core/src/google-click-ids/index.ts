/**
 * Google Ads click-ID persistence.
 *
 * When a MediaJel tag sees a Google Ads click ID (gclid / gbraid / wbraid) it keeps it, first-party, for Google's
 * 90-day click window, and carries it to every next route through to checkout:
 *   - in the URL: kept in the address bar after every route change, and added to same-site links when followed;
 *   - across pages and subdomains: a cookie on the site's root domain (+ localStorage);
 *   - across domains: added to outbound links at the moment a visitor follows (or right-clicks) them, and to
 *     navigations the page starts from script (window.open, location.href = … where the Navigation API exists) or
 *     with a meta refresh. The entry script downloads this chunk as soon as the tag runs and holds the page's script
 *     navigations until it arrives (load.ts); the chunk then carries the click in the landing URL at once
 *     (carryLanding), and the runtime takes that over when the tag's settings are final (carrier.ts);
 *   - into embedded menus/checkouts running our tag in an iframe: handed over by postMessage;
 *   - to Google: Google's own click cookie is restored whenever it is missing, on every page and again right before
 *     our Google Ads conversion fires, so every Google tag on the site sees the click;
 *   - kept alive: our cookie is rewritten on every page, on returning to the tab and on back-forward cache restores.
 *
 * Runs on the sites in the temporary rollout list (allowed-sites.ts, checked by gate.ts from the entry script, which
 * downloads this module as its own chunk only where it runs). Tag params: clickIds=true (on for a site not in the
 * list), clickIds=false (off), carryInUrl=false (keep it out of URLs on this site), decorateLinks=false|linker (no
 * link, script-navigation or meta refresh decoration, or outbound only to the crossDomainSites hosts),
 * seedGoogleCookie=false (never write Google's cookies). Global Privacy Control turns it off and clears what we stored;
 * consent mode denying ad_storage stops all reads, writes and sharing.
 */
import logger from "@mediajel/tracker-core/logger";
import { QueryStringContext } from "@mediajel/tracker-core/types";
import { gpcEnabled } from "@mediajel/tracker-core/utils/privacy-signals";

import {
  Carrier,
  carryWith,
  clickIdsBlocked,
  installCarrier,
  landingCarry,
  listedHosts,
  navigationUrl,
  scopeFor,
} from "./carrier";
import { ClickIdSet, clickIdsFromUrl, pickLatest } from "./click-ids";
import { buildCookie, readCookie } from "./cookies";
import { registerConversionHook } from "./conversion-hook";
import { Carry } from "./decorate";
import { frameOriginAllowed } from "./frame-origins";
import { startFrameBridge } from "./frame-bridge";
import { clickIdsEnabled, isFramed } from "./gate";
import { discoverCookieDomain } from "./root-domain";
import { createClickIdStore } from "./store";
import { keepClickIdsInUrl } from "./url-carry";

export interface ClickIdRuntime {
  /** The click to use right now, or null when there is none or privacy blocks it. */
  current: () => ClickIdSet | null;
  /** Makes the click visible to Google's tag before a conversion fires; returns the cookies written. */
  prepareConversion: () => string[];
}

const PROBE_COOKIE = "_mj_gcl_probe";

const storageOf = (win: Window): Storage | null => {
  try {
    return win.localStorage;
  } catch {
    return null;
  }
};

const cookieAccepted = (doc: Document, domain: string, secure: boolean): boolean => {
  const options = { domain, secure, framed: false };
  doc.cookie = buildCookie(PROBE_COOKIE, "1", { ...options, maxAge: 10 });
  const accepted = readCookie(doc.cookie, PROBE_COOKIE) === "1";
  if (accepted) doc.cookie = buildCookie(PROBE_COOKIE, "", { ...options, maxAge: 0 });
  return accepted;
};

// Where the click lives on this page: our cookie (on the site's root domain, unless the page is framed) and
// localStorage.
const openStore = (win: Window, nowSec: () => number) => {
  const doc = win.document;
  const secure = win.location.protocol === "https:";
  const framed = isFramed(win);
  const cookieDomain = framed
    ? null
    : discoverCookieDomain(win.location.hostname, (domain) => cookieAccepted(doc, domain, secure));
  const store = createClickIdStore({
    getCookies: () => doc.cookie,
    setCookie: (cookie) => {
      doc.cookie = cookie;
    },
    storage: storageOf(win),
    cookieDomain,
    secure,
    framed,
    nowSec,
  });
  return { store, cookieDomain };
};

// Hands the click to our tag in embedded menus and checkouts, and takes one from the page embedding this one.
const bridgeFrames = (
  win: Window,
  context: QueryStringContext,
  cookieDomain: string | null,
  current: () => ClickIdSet | null,
  capture: (received: ClickIdSet | null) => unknown,
): void =>
  startFrameBridge({
    win,
    appId: context.appId,
    current,
    offer: (set) => {
      capture(set);
    },
    schedule: (fn, ms) => {
      win.setTimeout(fn, ms);
    },
    allowedOrigin: (origin) => frameOriginAllowed(origin, cookieDomain || win.location.hostname, listedHosts(context)),
  });

// The runtime doesn't run on this page after all: whatever carryLanding started carrying stops.
const stopped = (win: Window, carrier: Carrier | null): null => {
  carryWith(win, carrier, null);
  return null;
};

// Rewrites both cookies when the visitor comes back to the tab or the page returns from the back-forward cache, so a
// long visit never outlives Safari's cap on script-set cookies.
const keepAlive = (win: Window, refresh: () => void): void => {
  const safely = () => {
    try {
      refresh();
    } catch {
      // never let this interfere with the page
    }
  };
  win.addEventListener("visibilitychange", () => {
    if (win.document.visibilityState === "visible") safely();
  });
  win.addEventListener("pageshow", (event) => {
    if ((event as PageTransitionEvent).persisted) safely();
  });
};

/**
 * Starts persistence on this page. `carrier` is the one carryLanding installed with the landing URL's click when this
 * chunk arrived (carrier.ts): the runtime gives it the stored click and its rules, or stops it when the runtime doesn't
 * run here.
 */
export const createClickIdRuntime = (
  context: QueryStringContext,
  win: Window,
  nowSec: () => number = () => Math.floor(Date.now() / 1000),
  sites?: string[],
  carrier: Carrier | null = null,
): ClickIdRuntime | null => {
  if (!clickIdsEnabled(context, win, sites)) return stopped(win, carrier);

  const { store, cookieDomain } = openStore(win, nowSec);
  if (gpcEnabled(win.navigator)) {
    store.clear();
    return stopped(win, carrier);
  }

  const blocked = () => clickIdsBlocked(win);
  const onPage = (): (ClickIdSet | null)[] => [
    clickIdsFromUrl(win.location.href, nowSec()),
    clickIdsFromUrl(navigationUrl(win), nowSec()),
  ];
  const current = (): ClickIdSet | null => (blocked() ? null : pickLatest(onPage().concat(store.load()), nowSec()));
  const capture = (received: ClickIdSet | null = null): ClickIdSet | null => {
    if (blocked()) return null;
    const set = pickLatest(onPage().concat(received, store.load()), nowSec());
    if (set) store.save(set);
    return set;
  };

  // Google's own click cookie is restored whenever it is missing: a click in the URL doesn't mean gtag processed it.
  const feedGoogle = (set: ClickIdSet | null): string[] =>
    set && context.seedGoogleCookie !== "false" && !blocked() ? store.seedGoogle(set) : [];
  const refresh = (): string[] => feedGoogle(capture());

  refresh();
  keepAlive(win, refresh);
  const currentIds = () => {
    const set = current();
    return set ? set.ids : null;
  };
  const scope = scopeFor(context, win, cookieDomain);
  const stored = (): Carry | null => {
    const ids = currentIds();
    return ids ? { ids, scope } : null;
  };
  carryWith(win, carrier, context.decorateLinks === "false" ? null : stored);
  if (context.carryInUrl !== "false") keepClickIdsInUrl(win, currentIds);
  bridgeFrames(win, context, cookieDomain, current, capture);

  return { current, prepareConversion: refresh };
};

/**
 * Starts carrying the click in the landing URL the moment this chunk has loaded, while the tag's settings may not be
 * final yet (load.ts asks, with the settings it has); startClickIds takes the carrier over. Null when the landing URL
 * has no click to carry.
 */
export const carryLanding = (context: QueryStringContext, win: Window): Carrier | null => {
  const source = landingCarry(win, context);
  return source ? installCarrier(win, source) : null;
};

let active: ClickIdRuntime | null = null;
let started = false;

/**
 * Starts persistence for this tag instance (once), taking over the carrier carryLanding installed, if any. Never throws
 * into the host page.
 */
export const startClickIds = (context: QueryStringContext, carrier: Carrier | null = null): void => {
  if (started) return;
  started = true;
  try {
    active = createClickIdRuntime(context, window, undefined, undefined, carrier);
  } catch (error) {
    logger.warn("Google click ID persistence could not start", error);
  }
  registerConversionHook(() => {
    try {
      return active ? active.prepareConversion() : [];
    } catch (error) {
      logger.warn("Google click ID could not be prepared for the conversion", error);
      return [];
    }
  });
};
