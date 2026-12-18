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
    expect(overridesFor(context({ "s3.tr": "456" }), undefined)).toEqual({ "s3.pv": "00000" });
    expect(overridesFor(context({ "s3.pv": "123", "s3.tr": "456" }), undefined)).toEqual({});
  });

  test("an array: the entry whose tag or appId is this tag's appId, else nothing", () => {
    const list = [
      { appId: "other", clickIds: "false" },
      { tag: "app-1", clickIds: "true" },
    ];
    expect(overridesFor(context(), list)).toEqual({ tag: "app-1", clickIds: "true" });
    expect(overridesFor(context({ appId: "app-2" }), list)).toEqual({});
  });

  // A hole in a hand-written array (`[a, , b]`) or a null used to throw, and the tag never started.
  test.each([
    ["null", null],
    ["a hole", undefined],
  ])("an array: %s is passed over on the way to the tag's entry", (_, empty) => {
    const list = [empty, { appId: "app-1", clickIds: "true" }];
    expect(overridesFor(context(), list)).toEqual({ appId: "app-1", clickIds: "true" });
  });

  test("an array: the first entry when two are this tag's", () => {
    const list = [
      { appId: "app-1", collector: "//first.example" },
      { appId: "app-1", collector: "//second.example" },
    ];
    expect(overridesFor(context(), list)).toEqual({ appId: "app-1", collector: "//first.example" });
  });

  test("an object keyed by appId: this tag's entry; any other object applies to every tag", () => {
    const keyed = { "app-1": { decorateLinks: "false" } };
    expect(overridesFor(context(), keyed)).toEqual({ decorateLinks: "false" });
    expect(overridesFor(context({ appId: "app-2" }), keyed)).toEqual(keyed);
  });

  test("one object for every tag: the object itself, with no 00000 fallback added", () => {
    const flat = { "s2.pv": "abc", environment: "jane" };
    expect(overridesFor(context(), flat)).toEqual({ "s2.pv": "abc", environment: "jane" });
  });

  test.each([
    ["a string", "clickIds=false"],
    ["a number", 7],
    ["true", true],
    ["a function", () => ({})],
  ])("anything else applies nothing: %s", (_, value) => {
    expect(overridesFor(context(), value)).toEqual({});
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
