/**
 * Carries the ad click to wherever the page sends its visitor next: links as they are followed (link-listener.ts),
 * window.open and navigations started from script (script-navigation.ts), and meta refresh redirects
 * (meta-refresh.ts). One set of listeners per page, which asks a swappable source what to add at the moment a URL is
 * decorated:
 *   - it is installed the moment the runtime chunk arrives (the entry script starts downloading it as soon as the tag
 *     runs, and holds the page's script navigations until then, see load.ts), carrying the click in the landing page's
 *     own URL with the settings the tag has so far;
 *   - the runtime hands it the stored click and the site's full rules (its cookie domain) once the tag's settings are
 *     final, or installs it then when the landing URL had no click to carry;
 *   - a null source carries nothing: the tag's final settings (custom tags, window.overrides) turned decoration off.
 */
import { QueryStringContext } from "@mediajel/tracker-core/types";
import { adStorageDenied, gpcEnabled } from "@mediajel/tracker-core/utils/privacy-signals";

import { clickIdsFromUrl } from "./click-ids";
import { CarrySource, PageScope } from "./decorate";
import { installLinkDecoration } from "./link-listener";
import { followMetaRefresh } from "./meta-refresh";
import { decorateScriptNavigations } from "./script-navigation";

export interface Carrier {
  /** Carries what this source says from now on; null carries nothing. */
  carry: (source: CarrySource | null) => void;
}

export const installCarrier = (win: Window, source: CarrySource): Carrier => {
  let active: CarrySource | null = source;
  const current: CarrySource = () => (active ? active() : null);
  installLinkDecoration(win.document, current);
  decorateScriptNavigations(win, current);
  followMetaRefresh(win, current);
  return {
    carry: (next) => {
      active = next;
    },
  };
};

/** Gives the carrier carryLanding installed a new source, or installs one for it when there is something to carry. */
export const carryWith = (win: Window, carrier: Carrier | null, source: CarrySource | null): void => {
  if (carrier) carrier.carry(source);
  else if (source) installCarrier(win, source);
};

/** Whether privacy signals stop the click from being read, stored or shared right now (read at every use). */
export const clickIdsBlocked = (win: Window): boolean => gpcEnabled(win.navigator) || adStorageDenied(win.dataLayer);

export const listedHosts = (context: QueryStringContext): string[] =>
  (context.crossDomainSites || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

export const scopeFor = (context: QueryStringContext, win: Window, cookieDomain: string | null): PageScope => ({
  hostname: win.location.hostname,
  cookieDomain,
  carryInUrl: context.carryInUrl !== "false",
  onlyHosts: context.decorateLinks === "linker" ? listedHosts(context) : undefined,
});

/** The URL the page was loaded with, even if an SPA has since rewritten the address bar. */
export const navigationUrl = (win: Window): string => {
  try {
    const entries = win.performance.getEntriesByType("navigation");
    return entries.length ? entries[0].name : "";
  } catch {
    return "";
  }
};

/**
 * What is carried from the moment the runtime chunk arrives until the runtime starts: the click in this page's URL, or
 * null when the URL has none (or the tag's settings turn decoration off). Only this hostname counts as the site until
 * the runtime has found its cookie domain.
 */
export const landingCarry = (
  win: Window,
  context: QueryStringContext,
  nowSec: number = Math.floor(Date.now() / 1000),
): CarrySource | null => {
  if (context.decorateLinks === "false") return null;
  const landing = clickIdsFromUrl(win.location.href, nowSec) || clickIdsFromUrl(navigationUrl(win), nowSec);
  if (!landing) return null;
  const scope = scopeFor(context, win, null);
  return () => (clickIdsBlocked(win) ? null : { ids: landing.ids, scope });
};
