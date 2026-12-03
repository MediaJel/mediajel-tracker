import { QueryStringContext } from "@mediajel/tracker-core/types";

type Overrides = Partial<QueryStringContext>;
type Log = (message: string) => void;

const silent: Log = () => undefined;

// No window.overrides at all: the "00000" ids for whichever of s3.pv / s3.tr the tag doesn't set.
const fallback = (context: QueryStringContext): Overrides => ({
  ...(context["s3.pv"] ? {} : { "s3.pv": "00000" }),
  ...(context["s3.tr"] ? {} : { "s3.tr": "00000" }),
});

// Old array format: the entry whose `tag` or `appId` is this tag's appId.
const fromList = (list: Overrides[], appId: string): Overrides =>
  list.find((override) => override.tag === appId || override.appId === appId) || {};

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
