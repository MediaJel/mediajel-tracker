/**
 * While the click-ID runtime is still downloading, holds the navigations a page starts from script, so a landing page
 * that sends its visitor on straight away (a redirect, a button tapped at once) still carries the ad click: the
 * navigation is cancelled and redone on release, once the runtime's carrier is in place to add the click, or as it was
 * if that takes longer than HOLD_MS. Only the navigations the carrier redoes are held (navigate-event.ts); links, forms
 * and the rest go ahead. A meta refresh needs no hold: its countdown starts once the page has loaded, and the runtime,
 * downloading while the page parses, holds up the page's load until it has run.
 */
import { isScriptNavigation, NavigateEvent, redo } from "./navigate-event";

const HOLD_MS = 2000;

export interface Hold {
  /** Stops holding and redoes the last navigation held, if any. Safe to call more than once. */
  release: () => void;
}

/** Holds script navigations until released, or null in a browser without the Navigation API. */
export const holdNavigations = (win: Window, holdMs: number = HOLD_MS): Hold | null => {
  const navigation = win.navigation;
  if (!navigation || typeof navigation.addEventListener !== "function") return null;
  let held: NavigateEvent | null = null;
  let released = false;
  const listener = (event: NavigateEvent) => {
    try {
      if (released || !isScriptNavigation(event)) return;
      event.preventDefault();
      held = event; // the latest navigation wins, as it would have
    } catch {
      // never get in the way of the navigation
    }
  };
  navigation.addEventListener("navigate", listener);
  let timer: number | undefined;
  const release = () => {
    if (released) return;
    released = true;
    win.clearTimeout(timer);
    if (typeof navigation.removeEventListener === "function") navigation.removeEventListener("navigate", listener);
    const next = held;
    held = null;
    try {
      if (next) redo(win, next, next.destination.url);
    } catch {
      // the page's own navigation would have failed the same way
    }
  };
  timer = win.setTimeout(release, holdMs);
  return { release };
};
