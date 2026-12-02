import { SnowplowTracker } from '@mediajel/tracker-core/snowplow/types';

export {default as withSnowplowSegmentsExtension} from './segments';
export {default as withDeduplicationExtension} from './deduplicator';
// The Google Ads and Bing Ads plugins are not re-exported here: apps/tracker imports each from its own
// file, on demand, so they load as their own chunks only on pages that ask for them.

export const applyExtensions = (
  tracker: SnowplowTracker,
  // Either load a function, false, or undefined for dynamic loading
  extensions: ((tracker: SnowplowTracker) => SnowplowTracker)[] | (((tracker: SnowplowTracker) => SnowplowTracker) | false | undefined)[] | undefined
): SnowplowTracker => {
  if (!extensions) return tracker;
  return (extensions as ((tracker: SnowplowTracker) => SnowplowTracker | false | undefined)[]).reduce(
    (currentTracker, extension) => (extension ? (extension as (tracker: SnowplowTracker) => SnowplowTracker)(currentTracker) : currentTracker),
    tracker
  );
};