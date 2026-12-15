import { MutableRefObject, useEffect } from "react";

import { Push } from "~/bridge/api";
import { PANEL_PORT } from "~/lib/ports";

/**
 * The background's push channel: recorded events, tracker status, verify results. Bound to
 * the tab so a second panel on another tab never sees this one's job.
 */

export type PushHandlers = { [K in Push["type"]]?: (push: Extract<Push, { type: K }>) => void };

/** One function for every push, routed by its type; a type nobody handles is dropped. */
export const receiverFor =
  (handlers: PushHandlers) =>
  (push: Push): void =>
    (handlers[push.type] as ((push: Push) => void) | undefined)?.(push);

const openPort = (id: number): chrome.runtime.Port | null => {
  try {
    return chrome.runtime.connect({ name: `${PANEL_PORT}:${id}` });
  } catch {
    // The extension was reloaded or disabled out from under this panel. Reconnecting would
    // spin forever, so stop; the panel is re-created with the next tab bind.
    return null;
  }
};

/**
 * Chrome recycles the service worker after about thirty seconds of quiet, and this port dies
 * with it. Connecting once left the panel permanently deaf: the background would stop the
 * recording and advance the job, and the operator would go on watching a Stop button that
 * never changed, because the only channel carrying that news was gone. Reconnect, and re-read
 * the job — whatever was pushed while there was no port is not resent.
 */
const listen = (id: number, receive: (push: Push) => void, onReconnect: () => void): (() => void) => {
  let port: chrome.runtime.Port | null = null;
  let closed = false;

  const connect = (): void => {
    const next = closed ? null : openPort(id);
    if (!next) return;
    port = next;
    next.onMessage.addListener(receive);
    next.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      port = null;
      if (closed) return;
      connect();
      onReconnect();
    });
  };

  connect();
  return () => {
    closed = true;
    port?.disconnect();
  };
};

interface Channel {
  tabIdRef: MutableRefObject<number | null>;
  /** Open only while a job is on screen. */
  active: boolean;
  /** A new site opens the channel again. */
  site: string;
  receive(push: Push): void;
  /** The port is back after the worker was recycled: read again what was missed meanwhile. */
  onReconnect(id: number): void;
}

export const usePushChannel = ({ tabIdRef, active, site, receive, onReconnect }: Channel): void => {
  useEffect(() => {
    const id = tabIdRef.current;
    if (id === null || !active) return;
    return listen(id, receive, () => onReconnect(id));
  }, [tabIdRef, active, site, receive, onReconnect]);
};
