/**
 * Carries the click on navigations a page starts from script, the way link decoration does for links a visitor
 * follows, and with the same rules for which URLs change:
 *   - window.open(url), in every browser;
 *   - location.href = … and location.assign/replace(…), through the Navigation API where the browser has it (current
 *     Chromium, Firefox and Safari): the navigation is cancelled and redone with the click added. Chromium and Firefox
 *     report a meta refresh redirect this way too; Safari doesn't (meta-refresh.ts covers it there).
 * Link clicks (decorated when clicked), form submissions, downloads, back/forward, reloads, changes within the page and
 * navigations something else on the page already cancelled are left alone (navigate-event.ts), and a failure here
 * never stops the navigation.
 */
import { Carry, CarrySource, decorateHref } from "./decorate";
import { isScriptNavigation, NavigateEvent, redo } from "./navigate-event";

const withClick = (url: string, win: Window, carry: Carry | null): string | null => {
  if (!carry) return null;
  const page = win.location.href;
  return decorateHref(url, new URL(url, page).href, carry.ids, { ...carry.scope, pageUrl: page });
};

const decorateWindowOpen = (win: Window, source: CarrySource): void => {
  const open = win.open;
  if (typeof open !== "function") return;
  win.open = function (this: Window, ...args: Parameters<Window["open"]>) {
    try {
      const decorated = args[0] ? withClick(String(args[0]), win, source()) : null;
      if (decorated) args[0] = decorated;
    } catch {
      // never get in the way of the popup
    }
    return open.apply(this, args);
  };
};

const redoScriptNavigations = (win: Window, source: CarrySource): void => {
  const navigation = win.navigation;
  if (!navigation || typeof navigation.addEventListener !== "function") return;
  navigation.addEventListener("navigate", (event: NavigateEvent) => {
    let decorated: string | null = null;
    try {
      decorated = isScriptNavigation(event) ? withClick(event.destination.url, win, source()) : null;
    } catch {
      decorated = null;
    }
    if (!decorated) return;
    event.preventDefault();
    try {
      redo(win, event, decorated);
    } catch {
      redo(win, event, event.destination.url);
    }
  });
};

export const decorateScriptNavigations = (win: Window, source: CarrySource): void => {
  decorateWindowOpen(win, source);
  redoScriptNavigations(win, source);
};
