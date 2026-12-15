import { DeployTargetKind } from "@mediajel/assistant-core/deploy/targets";

/**
 * Where the deployed tag will be served from — the exact URL the tag builds (standard base64
 * WITH padding, see tracker-core/utils/get-custom-tags.ts).
 *
 * The CDN base is passed in rather than read from the environment: the same code runs in an
 * extension build and in tests, and only the caller knows which.
 */

export const cdnUrl = (base: string, kind: DeployTargetKind, name: string): string | null => {
  if (!base) return null;
  return `${base}/${kind === "domain" ? "domains" : "app-ids"}/${btoa(name)}.js`;
};
