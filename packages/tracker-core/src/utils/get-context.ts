import { QueryStringContext, QueryStringParams } from "../types";

// Locates our tag

//* v2
//* v1

// What a tag that carries no `environment` runs as.
export const DEFAULT_ENVIRONMENT = "production";

const getContext = (): QueryStringContext => {
  const scripts: HTMLCollectionOf<HTMLScriptElement> = document.getElementsByTagName("script");
  const target: HTMLScriptElement = (document.currentScript as HTMLScriptElement) || scripts[scripts.length - 1];
  const substring: string = target.src.substring(target.src.indexOf("?"));
  const urlSearchParams: URLSearchParams = new URLSearchParams(substring);
  const { mediajelAppId, appId, version, ...params } = Object.fromEntries(
    urlSearchParams.entries(),
  ) as unknown as QueryStringParams;

  return {
    ...params,
    appId: appId || mediajelAppId || "", // Legacy support for old universal tag
    version: version || "1", // tracker version
    environment: params.environment || DEFAULT_ENVIRONMENT,
    // A tag loaded with `test` sends to the test collector, keeping test traffic out of production
    // data. Any non-empty value counts (test=false included), as it always has on the live tag. Both
    // URLs are baked in at build time from the CircleCI context, under the names the tag has always
    // read, and the build refuses to run without them (build-env.mjs).
    collector: (params.test ? process.env.MJ_STAGING_COLLECTOR_URL : process.env.MJ_PRODUCTION_COLLECTOR_URL) || "",
    // Regex mainly used to remove the "&amp;" and the '\\"' from the outerHTML
    tag: target.outerHTML.replace(/&amp;/g, "&").replace(/\\"/g, '"'),
  };
};

export default getContext;
