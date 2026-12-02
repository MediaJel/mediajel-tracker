import logger from "@mediajel/tracker-core/logger";
import { toBase64 } from "@mediajel/tracker-core/utils/base64";

/**
 * Runs one of the custom-tag files the frictionless bucket holds — `<kind>/<base64 of key>.js` — by
 * fetching it and inserting it as an inline script. A failure is logged and the tag carries on.
 */
export const loadCustomTag = async (kind: "app-ids" | "domains", key: string): Promise<void> => {
  // No custom-tag CDN configured (e.g. local/training builds) — skip rather than fetch from `undefined/...`.
  if (!process.env.FRICTIONLESS_CUSTOMTAG_URL) return;
  const url = `${process.env.FRICTIONLESS_CUSTOMTAG_URL}/${kind}/${toBase64(key)}.js`;

  try {
    const response = await fetch(url);

    const scriptText = await response.text();
    const script = document.createElement("script");
    script.type = "text/javascript";

    script.text = scriptText;
    document.head.appendChild(script);
    logger.info(`Successfully imported external script from ${url}`);
  } catch (error) {
    logger.warn(`Failed to import script from ${url}: ${error}`);
  }
};
