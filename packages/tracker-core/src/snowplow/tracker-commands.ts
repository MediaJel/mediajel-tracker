/**
 * Snowplow commands for one tag's own tracker.
 *
 * A bare command — `window.tracker("trackPageView")` — runs on EVERY tracker on the page. Each
 * MediaJel tag creates a tracker named after its appId, so on a page with two tags each tag's bare
 * commands also drove the other tag's tracker: the tag that started first sent its page view twice,
 * and an order a data source found was recorded twice under both.
 *
 * Snowplow runs a command on one tracker when the command is suffixed with that tracker's name:
 * "trackPageView:<name>". Both SDK builds the tag loads parse it the same way (sp.js 2.14.0 and
 * cnna.js 3.22.1; Snowplow documents it under "Managing multiple trackers").
 *
 * The suffix is split on ":" and ";", so a name containing either cannot be addressed. No live appId
 * has one, but a tag whose appId did would go silent, so it keeps sending bare commands, exactly as
 * every tag did before.
 */
const UNADDRESSABLE = /[:;]/;

export type TrackerCommands = (command: string, ...args: unknown[]) => void;

/** `name` is the tracker's namespace: the first argument its tag gave `newTracker`, the appId. */
export const commandsFor = (name: string): TrackerCommands => {
  const suffix = UNADDRESSABLE.test(name) ? "" : `:${name}`;
  return (command, ...args) => window.tracker(`${command}${suffix}`, ...args);
};
