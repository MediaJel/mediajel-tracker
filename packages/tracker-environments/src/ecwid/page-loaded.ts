import { guard } from "@mediajel/tracker-core/utils/guard";

import { EcwidPage } from "./types";

const POLL_INTERVAL_MS = 100;
const GIVE_UP_AFTER_MS = 30000;

/**
 * Calls `listener` every time the Ecwid storefront shows a page (Ecwid's OnPageLoaded event).
 *
 * An Ecwid store is a single-page app: moving from the cart to checkout to the confirmation page
 * does not reload the tag, so this event is the only signal that the shopper reached a new page.
 * Our tag can run before Ecwid's own script, so this waits for the Ecwid API, and stops waiting
 * after 30 seconds on a page that has none.
 */
export const onEcwidPageLoaded = (listener: (page: EcwidPage) => void): void => {
  const startedAt = Date.now();

  const poller = setInterval(
    guard(() => {
      const pageLoaded = window.Ecwid?.OnPageLoaded;
      if (pageLoaded) {
        clearInterval(poller);
        pageLoaded.add(guard(listener, "ecwid-page-loaded"));
      } else if (Date.now() - startedAt >= GIVE_UP_AFTER_MS) {
        clearInterval(poller);
      }
    }, "ecwid-api"),
    POLL_INTERVAL_MS,
  );
};
