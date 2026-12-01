import { loadCustomTag } from "@mediajel/tracker-core/utils/load-custom-tag";

/** The custom tags configured for this appId (frictionless `app-ids/` files). */
export const getAppIdTags = (appId: string): Promise<void> => loadCustomTag("app-ids", appId);
