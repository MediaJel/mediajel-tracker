/**
 * Which overrides a tag takes from `window.overrides` (packages/tracker-core/src/utils/resolve-overrides.ts).
 * A page, or the tag's frictionless app-ids file, can set it in three shapes: a flat object, an object
 * keyed by appId, or the legacy array. apps/tracker/src/index.ts merges the result over the tag's
 * query-string context, so anything returned here replaces what the tag itself asked for.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { isLoggingEnabled, setLoggingEnabled } from "../src/logger";
import type { QueryStringContext } from "../src/types";
import { applyOverrides, removeDisabledParams, resolveOverrides } from "../src/utils/resolve-overrides";

const APP_ID = "my-app";

const context = (params: object = {}): QueryStringContext =>
  ({ appId: APP_ID, collector: "//collector.example", ...params }) as QueryStringContext;

// Each shape logs which one was used; keep that out of the test output.
const loggingWas = isLoggingEnabled();
beforeAll(() => setLoggingEnabled(false));
afterAll(() => setLoggingEnabled(loggingWas));

describe("nothing on window.overrides", () => {
  test.each([
    ["neither Dstillery segment id", {}, { "s3.pv": "00000", "s3.tr": "00000" }],
    ["only s3.pv", { "s3.pv": "111" }, { "s3.tr": "00000" }],
    ["only s3.tr", { "s3.tr": "222" }, { "s3.pv": "00000" }],
    ["both Dstillery segment ids", { "s3.pv": "111", "s3.tr": "222" }, {}],
  ])("a tag with %s is given 00000 for each one it lacks", (_, params, want) => {
    expect(resolveOverrides(undefined, context(params))).toEqual(want);
  });
});

describe("the legacy array", () => {
  test("gives the tag the entry that carries its appId", () => {
    const overrides = [
      { appId: "other-app", collector: "//other.example" },
      { appId: APP_ID, collector: "//mine.example" },
    ];
    expect(resolveOverrides(overrides, context())).toEqual({ appId: APP_ID, collector: "//mine.example" });
  });

  test("also finds the entry by `tag`", () => {
    const overrides = [{ tag: APP_ID, logs: "false" as const }];
    expect(resolveOverrides(overrides, context())).toEqual({ tag: APP_ID, logs: "false" });
  });

  test("takes the first entry when two match", () => {
    const overrides = [
      { appId: APP_ID, collector: "//first.example" },
      { appId: APP_ID, collector: "//second.example" },
    ];
    expect(resolveOverrides(overrides, context())).toEqual({ appId: APP_ID, collector: "//first.example" });
  });

  test("gives nothing, not even the segment defaults, when no entry matches", () => {
    const overrides = [{ appId: "other-app", collector: "//other.example" }];
    expect(resolveOverrides(overrides, context())).toEqual({});
  });

  // A hole in a hand-written array (`[a, , b]`) or a null used to throw, and the tag never started.
  test.each([
    ["null", null],
    ["a hole", undefined],
  ])("passes over %s on its way to the tag's entry", (_, empty) => {
    const overrides = [empty, { appId: APP_ID, collector: "//mine.example" }];
    expect(resolveOverrides(overrides as any, context())).toEqual({ appId: APP_ID, collector: "//mine.example" });
  });
});

describe("an object keyed by appId", () => {
  test("gives the tag its own entry and none of the others", () => {
    const overrides = {
      [APP_ID]: { collector: "//mine.example" },
      "other-app": { collector: "//other.example" },
    };
    expect(resolveOverrides(overrides, context())).toEqual({ collector: "//mine.example" });
  });
});

describe("a flat object", () => {
  test("is the overrides itself, with no segment defaults added", () => {
    const overrides = { "s2.pv": "abc", environment: "jane" };
    expect(resolveOverrides(overrides, context())).toEqual({ "s2.pv": "abc", environment: "jane" });
  });

  test("is what a keyed object counts as when it has no entry for this tag", () => {
    const overrides = { "other-app": { collector: "//other.example" } };
    expect(resolveOverrides(overrides, context())).toEqual({ "other-app": { collector: "//other.example" } });
  });
});

describe("anything else on window.overrides", () => {
  test.each([
    ["a string", "collector"],
    ["a number", 7],
    ["true", true],
    ["a function", () => ({})],
  ])("%s gives nothing", (_, value) => {
    expect(resolveOverrides(value as any, context())).toEqual({});
  });
});

/**
 * `disabledParams` switches off something the tag asks for: the params it names are taken out of the
 * context, as if the tag had never carried them. It is read after the overrides are merged, so it
 * removes a param wherever its value came from. Only an override's list counts: one in the tag's own
 * URL is ignored.
 */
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
    const result = applyOverrides(overrides, tag);

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example", environment: "jane" });
  });

  test("removes a param even when the same override gives it a value", () => {
    const tag = context({ plugin: "googleAds" });
    const overrides = { plugin: "bingAds", disabledParams: "plugin" };
    const result = applyOverrides(overrides, tag);

    expect(result.context as object).toEqual({ appId: APP_ID, collector: "//collector.example" });
  });

  // Only an override may switch a param off. Were the tag's own list applied, a snippet could undo
  // whatever its override set by naming it, the `enable: "false"` that switches the tag off included.
  test("ignores a list in the tag's own URL, so a tag cannot undo what its override set", () => {
    const tag = context({ disabledParams: "enable,logs" });
    const result = applyOverrides({ enable: "false", logs: "false" }, tag);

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
    const result = applyOverrides(undefined, tag);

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
