import { MutableRefObject, useEffect } from "react";

import type { Identity } from "~/auth/cognito";
import { ask } from "~/bridge/api";
import { Settings } from "~/store/settings";

import type { Screen } from "./useJob";

/**
 * Bind to the tab this panel was opened for, and re-bind when the operator switches tabs —
 * the panel is a view onto a page, and following the page is what makes it feel like part of
 * the browser rather than a window that happens to be open.
 */

interface Binding {
  tabIdRef: MutableRefObject<number | null>;
  setSettings(settings: Settings): void;
  setIdentity(identity: Identity | null): void;
  setScreen(screen: Screen): void;
  loadJob(id: number): Promise<void>;
}

/**
 * `sidepanel.html?tab=<id>` pins the panel to that tab — an extension page can only be opened
 * that way by the extension itself or a test driving it, and it is what lets an end-to-end run
 * look at the real panel bound to a real page. 0 when nothing is pinned.
 */
const pinnedTab = (): number => Number(new URLSearchParams(window.location.search).get("tab"));

/** The tab the panel follows: the pinned one, or the one in front of the operator. */
const followedTab = async (pinned: number): Promise<chrome.tabs.Tab | undefined> =>
  pinned ? chrome.tabs.get(pinned) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

/** Whether a tab update is the followed tab arriving at a new URL. */
const arrived = (pinned: number, tabId: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab): boolean => {
  if (!change.url) return false;
  return pinned ? tabId === pinned : tab.active;
};

/** Bound: who is signed in and how the panel is set up, then the job — or the way to sign in. */
const enter = async (id: number, stale: () => boolean, on: Binding): Promise<void> => {
  const [state, stored] = await Promise.all([ask({ type: "auth/session" }), ask({ type: "settings/read" })]);
  if (stale()) return;
  on.setSettings(stored);
  on.setIdentity(state.identity);
  if (!state.identity) {
    on.setScreen("sign-in");
    return;
  }
  await on.loadJob(id);
};

export const useTabBinding = ({ tabIdRef, setSettings, setIdentity, setScreen, loadJob }: Binding): void => {
  useEffect(() => {
    let cancelled = false;
    const stale = (): boolean => cancelled;
    const pinned = pinnedTab();

    const bind = async (): Promise<void> => {
      const id = (await followedTab(pinned))?.id;
      if (cancelled || !id) return;
      tabIdRef.current = id;
      await enter(id, stale, { tabIdRef, setSettings, setIdentity, setScreen, loadJob });
    };

    void bind();
    const onActivated = (): void => (pinned ? undefined : void bind());
    // Activation is not enough. Opening the client's site in a NEW tab activates it while it is
    // still the new-tab page, so the bind above resolves to no site and nothing re-runs once the
    // real URL arrives — the operator gets "this tab is not on a website yet" on a loaded page.
    // Re-bind when the tab this panel follows finishes navigating.
    const onUpdated = (tabId: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab): void => {
      if (arrived(pinned, tabId, change, tab)) void bind();
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      cancelled = true;
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [tabIdRef, setSettings, setIdentity, setScreen, loadJob]);
};
