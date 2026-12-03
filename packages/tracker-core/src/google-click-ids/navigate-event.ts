/**
 * The Navigation API's navigate event, as far as the click-ID code reads it, and which navigations count as started by
 * the page's own script: location.href = …, location.assign/replace(…), window.open into this window and, in Chromium
 * and Firefox, a meta refresh, each to an http(s) page. Shared by the entry script's brief hold (hold.ts) and the
 * carrier (script-navigation.ts), so both treat the same navigations as theirs.
 */
export interface NavigateEvent {
  cancelable: boolean;
  defaultPrevented: boolean;
  userInitiated: boolean;
  sourceElement?: Element | null;
  formData: unknown;
  downloadRequest: string | null;
  hashChange: boolean;
  navigationType: string;
  destination: { url: string; sameDocument: boolean };
  preventDefault: () => void;
}

// A link or form element started it (the link rules already decided). Browsers that report the element say so
// directly; Safari also marks a script navigation inside a click handler as user-initiated, so that flag is only the
// fallback where sourceElement isn't reported.
const startedByElement = (event: NavigateEvent): boolean =>
  "sourceElement" in event ? !!event.sourceElement : event.userInitiated;

// Leaves this document for a new page (no download, form data, history traversal or reload), and is still ours to
// redo: nothing on the page has cancelled it.
const leavesThePage = (event: NavigateEvent): boolean =>
  event.cancelable &&
  !event.defaultPrevented &&
  !event.formData &&
  !event.downloadRequest &&
  !event.hashChange &&
  !event.destination.sameDocument &&
  (event.navigationType === "push" || event.navigationType === "replace");

// Goes to a web page. tel:, mailto: and app links hand off to another app: they never carry the click, and one that is
// cancelled and redone may no longer count as the visitor's tap, so they are never ours.
const toWebPage = (event: NavigateEvent): boolean => /^https?:/i.test(event.destination.url);

/** Started by the page's script, leaving the page for another web page, and still ours to cancel and redo. */
export const isScriptNavigation = (event: NavigateEvent): boolean =>
  leavesThePage(event) && toWebPage(event) && !startedByElement(event);

/** Goes to `url` the way the cancelled navigation was going: replacing this history entry or adding one. */
export const redo = (win: Window, event: NavigateEvent, url: string): void =>
  event.navigationType === "replace" ? win.location.replace(url) : win.location.assign(url);
