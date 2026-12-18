/**
 * `disabledParams` (packages/tracker-core/src/utils/overrides.ts) switches off something the tag asks
 * for: the params it names are taken out of the context, as if the tag had never carried them. It is
 * read after the overrides are merged, so it removes a param wherever its value came from. Only an
 * override's list counts: one in the tag's own URL is ignored.
 *
 * Which overrides apply to a tag, in each form `window.overrides` takes, is in overrides.test.ts.
 */
import { describe, expect, test } from "bun:test";

import type { QueryStringContext } from "../src/types";
import { applyOverrides, removeDisabledParams } from "../src/utils/overrides";

const APP_ID = "my-app";

const context = (params: object = {}): QueryStringContext =>
  ({ appId: APP_ID, collector: "//collector.example", ...params }) as QueryStringContext;

describe("disabledParams", () => {
  const TAG = { environment: "jane", plugin: "googleAds", conversionId: "AW-1", conversionLabel: "LABEL" };

  test("takes the params it names out of the context, and itself with them", () => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: "plugin,conversionId,conversionLabel" }));

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", environment: "jane" });
    expect(result.removed).toEqual(["plugin", "conversionId", "conversionLabel"]);
    expect(result.skipped).toEqual([]);
  });

  test("ignores the spaces around a name", () => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: " plugin , conversionId " }));

    expect(result.context as object).toEqual({
      appId: APP_ID,
      collector: "//collector.example",
      environment: "jane",
      conversionLabel: "LABEL",
    });
    expect(result.removed).toEqual(["plugin", "conversionId"]);
  });

  test.each([
    ["a flat object", { disabledParams: "plugin" }],
    ["an object keyed by appId", { [APP_ID]: { disabledParams: "plugin" } }],
    ["the legacy array", [{ appId: APP_ID, disabledParams: "plugin" }]],
  ])("set through %s, removes a param the tag's own URL carries", (_, overrides) => {
    const tag = context({ environment: "jane", plugin: "googleAds" });
    const result = applyOverrides(tag, overrides);

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", environment: "jane" });
  });

  test("removes a param even when the same override gives it a value", () => {
    const tag = context({ plugin: "googleAds" });
    const overrides = { plugin: "bingAds", disabledParams: "plugin" };
    const result = applyOverrides(tag, overrides);

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example" });
  });

  // Only an override may switch a param off. Were the tag's own list applied, a snippet could undo
  // whatever its override set by naming it, the `enable: "false"` that switches the tag off included.
  test("ignores a list in the tag's own URL, so a tag cannot undo what its override set", () => {
    const tag = context({ disabledParams: "enable,logs" });
    const result = applyOverrides(tag, { enable: "false", logs: "false" });

    expect(result.context as object).toEqual({
      appId: APP_ID,
      collector: "//collector.example",
      enable: "false",
      logs: "false",
    });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  test("ignores a list in the tag's own URL on a page that sets no overrides", () => {
    const tag = context({ plugin: "googleAds", disabledParams: "plugin,s3.pv" });
    const result = applyOverrides(tag, undefined);

    expect(result.context as object).toEqual({
      appId: APP_ID,
      collector: "//collector.example",
      plugin: "googleAds",
      "s3.pv": "00000",
      "s3.tr": "00000",
    });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  // The entry script reads the overrides twice and gives its log only the second time (overrides.test.ts).
  test("says which form of window.overrides it used only when given a log", () => {
    const lines: string[] = [];
    applyOverrides(context(), { disabledParams: "plugin" });
    applyOverrides(context(), { disabledParams: "plugin" }, (line) => lines.push(line));

    expect(lines).toEqual(["Using default single overrides for appId: my-app"]);
  });

  test("leaves the params the tag cannot run without, and says it skipped them", () => {
    const result = removeDisabledParams(context({ version: "2", disabledParams: "appId,collector,version" }));

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", version: "2" });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual(["appId", "collector", "version"]);
  });

  // `test` has chosen the collector by the time this runs, and the collector is never removed: taking
  // `test` out would only make the log say a test tag had stopped being one.
  test("leaves `test` alone, as it leaves the collector `test` chose, and says it skipped it", () => {
    const tag = context({ collector: "//test-collector.example", test: "true", disabledParams: "test" });
    const result = removeDisabledParams(tag);

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//test-collector.example", test: "true" });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual(["test"]);
  });

  // A tag that never carried `environment` runs as "production" (get-context.ts), not without one.
  test("puts a disabled `environment` back to the one a tag without it runs as", () => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: "environment" }));

    expect(result.context as object).toEqual({
      appId: APP_ID,
      collector: "//collector.example",
      ...TAG,
      environment: "production",
    });
    expect(result.removed).toEqual(["environment"]);
    expect(result.skipped).toEqual([]);
  });

  test.each([
    ["spelled in another case", "conversionid"],
    ["the tag does not carry", "tagId"],
    ["that only an object's prototype has", "toString"],
  ])("skips a name %s", (_, name) => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: name }));

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", ...TAG });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([name]);
  });

  test("removes a name listed twice once, without also reporting it skipped", () => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: "plugin,plugin" }));

    expect(result.removed).toEqual(["plugin"]);
    expect(result.skipped).toEqual([]);
  });

  test.each([
    ["an empty list", ""],
    ["a list of nothing but commas", " , ,"],
  ])("%s removes nothing but itself", (_, list) => {
    const result = removeDisabledParams(context({ ...TAG, disabledParams: list }));

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", ...TAG });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  test("a tag without it keeps every param", () => {
    const result = removeDisabledParams(context(TAG));

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", ...TAG });
    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([]);
  });
});
