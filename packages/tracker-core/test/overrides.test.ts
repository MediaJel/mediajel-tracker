/**
 * window.overrides (packages/tracker-core/src/utils/overrides.ts): which overrides apply to a tag, in each form a page
 * (or a custom tag) can set them. The entry script reads them when the tag starts and again after its custom tags.
 */
import { describe, expect, test } from "bun:test";

import { overridesFor } from "../src/utils/overrides";

const context = (extra: Record<string, string> = {}) => ({ appId: "app-1", ...extra }) as any;

describe("overridesFor", () => {
  test("no overrides: the 00000 fallback for whichever of s3.pv and s3.tr the tag doesn't set", () => {
    expect(overridesFor(context(), undefined)).toEqual({ "s3.pv": "00000", "s3.tr": "00000" });
    expect(overridesFor(context({ "s3.pv": "123" }), undefined)).toEqual({ "s3.tr": "00000" });
  });

  test("an array: the entry whose tag or appId is this tag's appId, else nothing", () => {
    const list = [
      { appId: "other", clickIds: "false" },
      { tag: "app-1", clickIds: "true" },
    ];
    expect(overridesFor(context(), list)).toEqual({ tag: "app-1", clickIds: "true" });
    expect(overridesFor(context({ appId: "app-2" }), list)).toEqual({});
  });

  test("an object keyed by appId: this tag's entry; any other object applies to every tag", () => {
    const keyed = { "app-1": { decorateLinks: "false" } };
    expect(overridesFor(context(), keyed)).toEqual({ decorateLinks: "false" });
    expect(overridesFor(context({ appId: "app-2" }), keyed)).toEqual(keyed);
  });

  test("anything else applies nothing", () => {
    expect(overridesFor(context(), "clickIds=false")).toEqual({});
  });

  test("says which form it used only when given a log", () => {
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);
    expect(overridesFor(context(), { "app-1": {} })).toEqual({});
    overridesFor(context(), undefined, log);
    overridesFor(context(), { "app-1": {} }, log);
    overridesFor(context(), { clickIds: "false" }, log);
    expect(lines).toEqual([
      "Using default fallback overrides for appId: app-1",
      "Using New Array overrides for appId: app-1",
      "Using default single overrides for appId: app-1",
    ]);
  });
});
