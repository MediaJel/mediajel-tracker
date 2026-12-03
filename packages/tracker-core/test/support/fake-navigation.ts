/**
 * A page's Navigation API, for tests (bun has no DOM): window.navigation with its "navigate" listeners, and a location
 * whose assign/replace start a navigation the way a browser does. Listeners see each navigation in the order they were
 * added, and see it cancelled once one of them has. A navigation that isn't cancelled is recorded in `went`, so a
 * navigation a listener cancels and redoes is seen again, as it is in a browser.
 */
type NavigateListener = (event: any) => void;

/** Where the page went: "push" for location.href = … or assign, "replace" for location.replace. */
interface Went {
  type: string;
  url: string;
}

export const fakeNavigation = () => {
  let listeners: NavigateListener[] = [];
  const went: Went[] = [];
  const navigation = {
    addEventListener: (type: string, fn: NavigateListener) => {
      if (type === "navigate") listeners.push(fn);
    },
    removeEventListener: (type: string, fn: NavigateListener) => {
      listeners = listeners.filter((other) => type !== "navigate" || other !== fn);
    },
  };
  /**
   * Starts a navigation to `url` the way a script does (location.href = …); `overrides` make it another kind. The event
   * has no sourceElement unless `overrides` gives one, as in a browser that doesn't report it. True when a listener
   * cancelled it.
   */
  const navigate = (url: string, overrides: Record<string, unknown> = {}): boolean => {
    let cancelled = false;
    const event: any = {
      cancelable: true,
      defaultPrevented: false,
      userInitiated: false,
      formData: null,
      downloadRequest: null,
      hashChange: false,
      navigationType: "push",
      destination: { url, sameDocument: false },
      ...overrides,
    };
    event.preventDefault = () => {
      cancelled = true;
      event.defaultPrevented = true;
    };
    for (const listener of listeners.slice()) listener(event);
    if (!event.defaultPrevented) went.push({ type: event.navigationType, url: event.destination.url });
    return cancelled;
  };
  const location = {
    assign: (url: string) => void navigate(url),
    replace: (url: string) => void navigate(url, { navigationType: "replace" }),
  };
  return { navigation, location, navigate, went, listening: () => listeners.length };
};
