import { withoutThirdPartyTags } from "@mediajel/tracker-core/snowplow/extensions/register-third-party-tags";
import { SnowplowTracker } from "@mediajel/tracker-core/snowplow/types";
import { CartEvent, SignupParams, TransactionEvent } from "@mediajel/tracker-core/types";
import { guard } from "@mediajel/tracker-core/utils/guard";

/**
 * What a page calls to report something itself: window.trackTrans, trackSignUp, addToCart and
 * removeFromCart. A page has one of each however many MediaJel tags it carries, so each report is
 * handed to every appId on the page, once.
 *
 * Each tag used to assign its own handlers over the previous tag's. The page then reached only the
 * tag that happened to start last (when that was a sign-up pixel, which has no ecommerce handler,
 * window.trackTrans did nothing), and the other tags got the event only because that one tag's
 * Snowplow commands ran on every tracker on the page. A tag's commands now reach its own tracker
 * alone (tracker-commands.ts), so each appId has to be told.
 *
 * Tags that share an appId share a tracker, so they get one report between them: it goes to the
 * most recently started of them that handles that kind of event. A page whose tags all have one
 * appId therefore behaves as it always has.
 */
type Handler<T> = (input: T) => void;
type HandlerOf<T> = (tag: SnowplowTracker) => Handler<T> | undefined;

export const createPageApi = () => {
  const tags: SnowplowTracker[] = [];

  const handlers = <T>(handlerOf: HandlerOf<T>): Handler<T>[] => {
    const byAppId = new Map<string, Handler<T>>();
    tags.forEach((tag) => {
      const handler = handlerOf(tag);
      if (handler) byAppId.set(tag.context.appId, handler);
    });
    return Array.from(byAppId.values());
  };

  const toEachAppId =
    <T>(name: string, handlerOf: HandlerOf<T>): Handler<T> =>
    (input) =>
      handlers(handlerOf).forEach((handle, index) => {
        const report = () => handle(input);
        // A tag that fails must not keep the report from the next one, and the tags the page
        // registered for itself fire with the first report only (see withoutThirdPartyTags).
        guard(index === 0 ? report : () => withoutThirdPartyTags(report), name)();
      });

  const api = {
    trackTrans: toEachAppId<TransactionEvent>("trackTrans", (tag) => tag.ecommerce?.trackTransaction),
    trackSignUp: toEachAppId<Partial<SignupParams>>("trackSignUp", (tag) => tag.trackSignup),
    addToCart: toEachAppId<CartEvent>("addToCart", (tag) => tag.ecommerce?.trackAddToCart),
    removeFromCart: toEachAppId<CartEvent>("removeFromCart", (tag) => tag.ecommerce?.trackRemoveFromCart),
  };

  /** Adds a tag, with its extensions applied, to those the page's reports go to. */
  return (tracker: SnowplowTracker): void => {
    tags.push(tracker);
    Object.assign(window, api);
  };
};

/** The page's one set of reporting functions; every tag on the page joins it as it starts. */
export const exposeToPage = createPageApi();
