import logger from "@mediajel/tracker-core/logger";
import { ContextOverrides, QueryStringContext, WindowOverrides } from "@mediajel/tracker-core/types";
import { DEFAULT_ENVIRONMENT } from "@mediajel/tracker-core/utils/get-context";

/**
 * The overrides that apply to one tag, picked out of whatever `window.overrides` holds. The caller
 * merges the result over the tag's query-string context.
 *
 *   nothing set               the Dstillery segment defaults
 *   [{ appId | tag, ... }]    legacy array: the first entry whose `appId` or `tag` is this tag's appId
 *   { [appId]: { ... } }      keyed: this tag's entry
 *   { ... }                   flat: the object itself, which is what the frictionless app-ids files set
 */
export const resolveOverrides = (
  windowOverrides: WindowOverrides | undefined,
  context: QueryStringContext,
): ContextOverrides => {
  const { appId } = context;

  if (!windowOverrides) {
    logger.debug(`Using default fallback overrides for appId: ${appId}`);
    return {
      ...(context["s3.pv"] ? {} : { "s3.pv": "00000" }),
      ...(context["s3.tr"] ? {} : { "s3.tr": "00000" }),
    };
  }

  if (Array.isArray(windowOverrides)) {
    // `override &&`: a null or a hole in a hand-written array is passed over, not read.
    const matchingOverride = windowOverrides.find(
      (override) => override && (override.tag === appId || override.appId === appId),
    );
    logger.debug(`Using default overrides for appId: ${appId}`);
    return matchingOverride || {};
  }

  if (typeof windowOverrides === "object") {
    if (appId && windowOverrides[appId]) {
      logger.debug(`Using New Array overrides for appId: ${appId}`);
      return windowOverrides[appId];
    }
    // No entry for this appId, so the object is taken as one tag's overrides.
    logger.debug(`Using default single overrides for appId: ${appId}`);
    return windowOverrides;
  }

  // Not an object at all (a string, a number...): nothing to apply.
  return {};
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
 * The context a tag runs with: its overrides merged over what its own URL carries, then the params
 * the override's `disabledParams` names taken out.
 *
 * A `disabledParams` in the tag's own URL is dropped before the merge, so only an override can switch
 * a param off. Were the tag's list applied, a snippet could undo whatever its override set by naming
 * it, the `enable: "false"` that switches the tag off included.
 */
export const applyOverrides = (
  windowOverrides: WindowOverrides | undefined,
  context: QueryStringContext,
): DisabledParams =>
  removeDisabledParams({ ...context, disabledParams: undefined, ...resolveOverrides(windowOverrides, context) });
