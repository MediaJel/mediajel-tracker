import { QueryStringContext } from "@mediajel/tracker-core/types";
import { DEFAULT_ENVIRONMENT } from "@mediajel/tracker-core/utils/get-context";

type Overrides = Partial<QueryStringContext>;
type Log = (message: string) => void;

const silent: Log = () => undefined;

// No window.overrides at all: the "00000" ids for whichever of s3.pv / s3.tr the tag doesn't set.
const fallback = (context: QueryStringContext): Overrides => ({
  ...(context["s3.pv"] ? {} : { "s3.pv": "00000" }),
  ...(context["s3.tr"] ? {} : { "s3.tr": "00000" }),
});

// Old array format: the entry whose `tag` or `appId` is this tag's appId. `override &&`: a null or a hole in a
// hand-written array is passed over, not read.
const fromList = (list: Overrides[], appId: string): Overrides =>
  list.find((override) => override && (override.tag === appId || override.appId === appId)) || {};

/**
 * The window.overrides that apply to this tag, to merge over its query-string settings. A page (or one of its custom
 * tags) sets them before the tag reads them: an array of objects matched by `tag` or `appId`, an object keyed by
 * appId, or one object for every tag on the page.
 */
export const overridesFor = (context: QueryStringContext, overrides: unknown, log: Log = silent): Overrides => {
  if (!overrides) {
    log(`Using default fallback overrides for appId: ${context.appId}`);
    return fallback(context);
  }
  if (Array.isArray(overrides)) {
    log(`Using default overrides for appId: ${context.appId}`);
    return fromList(overrides, context.appId);
  }
  if (typeof overrides !== "object") return {};
  const forThisTag = context.appId ? (overrides as Record<string, Overrides>)[context.appId] : undefined;
  if (forThisTag) {
    log(`Using New Array overrides for appId: ${context.appId}`);
    return forThisTag;
  }
  log(`Using default single overrides for appId: ${context.appId}`);
  return overrides as Overrides;
};

// Never removed: without `appId` or `collector` the tag has nothing to send or nowhere to send it, and
// a tag without `version` does not fall back to the default tracker, it loads the other one. `test`
// has chosen the collector by the time this runs (get-context.ts), so it stays with the collector.
const REQUIRED_PARAMS = ["appId", "collector", "version", "test"];

export interface DisabledParams {
  /** The context without the params that were disabled, and without `disabledParams` itself. */
  context: QueryStringContext;
  /** The names that were taken out. */
  removed: string[];
  /** The names that were listed but left alone: required by the tag, or not set on it. */
  skipped: string[];
}

/**
 * Takes the params named in `disabledParams` (comma-separated) out of a tag's context, as if the tag
 * had never carried them. Set through an override, to switch off something the tag's own URL asks
 * for; it runs on the merged context (see `applyOverrides`), so it removes a param wherever its value
 * came from.
 *
 * Says nothing itself: the caller logs `removed` and `skipped` once it knows whether logging is on.
 */
export const removeDisabledParams = (context: QueryStringContext): DisabledParams => {
  const { disabledParams, ...rest } = context;
  const remaining: Record<string, unknown> = rest;
  const names = new Set(
    String(disabledParams ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
  );

  const removed: string[] = [];
  const skipped: string[] = [];

  names.forEach((name) => {
    if (REQUIRED_PARAMS.includes(name) || !Object.prototype.hasOwnProperty.call(remaining, name)) {
      skipped.push(name);
      return;
    }
    delete remaining[name];
    removed.push(name);
  });

  // A tag that never carried `environment` runs as the default one (get-context.ts), not without one.
  if (removed.includes("environment")) rest.environment = DEFAULT_ENVIRONMENT;

  return { context: rest, removed, skipped };
};

/**
 * The context a tag runs with: the overrides that apply to it (`overridesFor`) merged over what its
 * own URL carries, then the params the override's `disabledParams` names taken out.
 *
 * A `disabledParams` in the tag's own URL is dropped before the merge, so only an override can switch
 * a param off. Were the tag's list applied, a snippet could undo whatever its override set by naming
 * it, the `enable: "false"` that switches the tag off included.
 */
export const applyOverrides = (context: QueryStringContext, overrides: unknown, log?: Log): DisabledParams =>
  removeDisabledParams({ ...context, disabledParams: undefined, ...overridesFor(context, overrides, log) });
