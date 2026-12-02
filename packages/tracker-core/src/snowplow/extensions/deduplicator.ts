import { createLogger } from "@mediajel/tracker-core/logger";
import { SnowplowTracker } from "../types";

interface TryParseJSONObjectResult {
  type: "object" | "array" | "string";
  value: object | string;
}
// add a check to check if the jsonString is an array
function tryParseJSONObject(jsonString: string): TryParseJSONObjectResult {
  try {
    var o: object = JSON.parse(jsonString);
    if (o && typeof o === "object") {
      return { type: "object", value: o };
    }
    if (Array.isArray(o)) {
      return { type: "array", value: o };
    }

    return { type: "string", value: jsonString };
  } catch (e) {
    return { type: "string", value: jsonString };
  }
}

const withDeduplicationExtension = (snowplow: SnowplowTracker) => {
  const logger = createLogger("MJ:Deduplication");
  const { trackSignup: originalTrackSignup, ecommerce } = snowplow;

  const getStorageKey = (eventType: string) => `${snowplow.context.appId}_${eventType}`;

  const deduplicateEvent = <T>(
    originalMethod: (input: T) => void,
    eventType: string,
    input: T,
    idField: (keyof T)[],
  ) => {
    const storageKey = getStorageKey(eventType);
    const eventId = idField.map((key) => input[key]).join(":");
    let value: string | null = localStorage.getItem(storageKey);
    let existingIds: string[] = [];

    if (value) {
      const parsed = tryParseJSONObject(value);
      if (parsed?.type === "object") {
        existingIds = parsed.value as string[];
      } else if (parsed?.type === "string") {
        existingIds = [parsed.value as string];
      }
    }

    logger.debug("existingIds", existingIds);
    if (existingIds.includes(eventId)) {
      logger.warn(`${eventType} with id ${eventId} already tracked. Discarding duplicate.`);
      return;
    }

    originalMethod(input);
    localStorage.setItem(storageKey, JSON.stringify([...existingIds, eventId]));
  };

  // Sign-ups first, and whether or not there is an ecommerce handler: event=signup and
  // event=impression tags have none, and they are the tags that send sign-ups. Returning early on
  // the missing handler left the sign-up pixel re-sending its event on every page load.
  snowplow.trackSignup = (input) => deduplicateEvent(originalTrackSignup, "signUp", input, ["uuid", "emailAddress"]);

  if (!ecommerce) return snowplow;

  const {
    trackTransaction: originalTrackTransaction,
    trackAddToCart: originalTrackAddToCart,
    trackRemoveFromCart: originalTrackRemoveFromCart,
  } = ecommerce;

  ecommerce.trackTransaction = (input) => deduplicateEvent(originalTrackTransaction, "transaction", input, ["id"]);

  ecommerce.trackAddToCart = (input) =>
    deduplicateEvent(originalTrackAddToCart, "addToCart", input, ["name", "quantity"]);

  ecommerce.trackRemoveFromCart = (input) =>
    deduplicateEvent(originalTrackRemoveFromCart, "removeFromCart", input, ["name", "quantity"]);

  return snowplow;
};

export default withDeduplicationExtension;
