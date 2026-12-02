/**
 * Entry-script side of click-ID persistence. The entry script carries only this, the rollout check (gate.ts) and a
 * brief navigation hold (hold.ts); the rest is the runtime's own chunk, downloaded only where it runs.
 *   - beginClickIds, as soon as the tag runs and before it waits on anything: on a page where it runs, starts
 *     downloading the runtime and, when the page URL carries a click, holds the page's script navigations until the
 *     runtime arrives and starts carrying that click (carrier.ts). A landing page that sends its visitor on straight
 *     away therefore still passes the ad click along.
 *   - start, once the tag's settings are final (custom tags and window.overrides applied): starts the runtime, which
 *     takes the carrier over; stop, when the tag turns out to be disabled.
 * Never throws into the host page.
 */
import logger from "@mediajel/tracker-core/logger";
import { QueryStringContext } from "@mediajel/tracker-core/types";

import type { Carrier } from "./carrier";
import { clickIdsEnabled } from "./gate";
import { Hold, holdNavigations } from "./hold";

interface Runtime {
  carryLanding: (context: QueryStringContext, win: Window) => Carrier | null;
  startClickIds: (context: QueryStringContext, carrier: Carrier | null) => void;
}

export interface ClickIdLoader {
  /** Starts the runtime with the tag's final settings. */
  start: (context: QueryStringContext) => void;
  /** The tag won't run on this page after all: nothing more is held or carried. */
  stop: () => void;
}

const downloadRuntime = (): Promise<Runtime> =>
  import("./index").then(({ carryLanding, startClickIds }) => ({ carryLanding, startClickIds }));

// A Google Ads click in the page URL, by the look of it (the runtime reads it properly).
const CLICK_PARAM = /[?&#](gclid|gbraid|wbraid)=/i;

// It runs on this page with these settings (null: the tag turned out to be disabled).
const runs = (context: QueryStringContext | null, win: Window): context is QueryStringContext =>
  !!context && context.enable !== "false" && !!context.appId && clickIdsEnabled(context, win);

const holdsNavigations = (context: QueryStringContext, win: Window): Hold | null =>
  context.decorateLinks !== "false" && CLICK_PARAM.test(win.location.href) ? holdNavigations(win) : null;

export const beginClickIds = (
  early: QueryStringContext,
  win: Window = window,
  download: () => Promise<Runtime> = downloadRuntime,
): ClickIdLoader => {
  let settings: QueryStringContext | null = early; // the early settings until start() has the final ones
  let carrier: Carrier | null = null;
  let hold: Hold | null = null;
  let runtime: Promise<Runtime> | null = null;
  const release = () => hold && hold.release();
  const stopCarrying = () => {
    if (carrier) carrier.carry(null);
    release();
  };

  try {
    if (runs(early, win)) {
      hold = holdsNavigations(early, win);
      runtime = download();
      runtime
        .then((loaded) => {
          carrier = runs(settings, win) ? loaded.carryLanding(settings, win) : null;
        })
        .catch((error) => logger.warn("Google click ID persistence could not load", error))
        .then(release);
    }
  } catch (error) {
    release();
    logger.warn("Google click ID persistence could not start", error);
  }

  return {
    stop: () => {
      settings = null;
      stopCarrying();
    },
    start: (final) => {
      settings = final;
      try {
        if (!runs(final, win)) return stopCarrying();
        (runtime || download())
          .then((loaded) => loaded.startClickIds(final, carrier))
          .catch((error) => logger.warn("Google click ID persistence could not load", error));
      } catch (error) {
        logger.warn("Google click ID persistence could not start", error);
      }
    },
  };
};
