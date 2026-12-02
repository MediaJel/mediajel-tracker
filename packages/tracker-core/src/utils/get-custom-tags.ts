import { loadCustomTag } from "@mediajel/tracker-core/utils/load-custom-tag";

/** The custom tags configured for this site's hostname (frictionless `domains/` files). */
export const getCustomTags = (): Promise<void> => loadCustomTag("domains", window.location.hostname);
