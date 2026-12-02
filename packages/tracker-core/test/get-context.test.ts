/**
 * Which collector a tag sends to (packages/tracker-core/src/utils/get-context.ts). A tag loaded with
 * `test` goes to the test collector so test traffic stays out of production data; any non-empty value
 * counts, test=false included, which is how the live tag has always read it. In a Parcel build both
 * URLs are inlined; here they are read from process.env at call time.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import getContext from "../src/utils/get-context";

const PRODUCTION = "//collector-azsx401.dmp.cnna.io";
const TESTING = "//collector.dmp.mediajel.ninja";

const originalEnv = { ...process.env };

// getContext reads its configuration from the script element that loaded it (bun has no DOM).
const loadedFrom = (src: string) => {
  const script = { src, outerHTML: `<script src="${src}"></script>` };
  (globalThis as any).document = { currentScript: script, getElementsByTagName: () => [script] };
};

beforeEach(() => {
  process.env.MJ_PRODUCTION_COLLECTOR_URL = PRODUCTION;
  process.env.MJ_STAGING_COLLECTOR_URL = TESTING;
});

afterEach(() => {
  delete (globalThis as any).document;
  process.env = { ...originalEnv };
});

describe("collector", () => {
  test("a tag without `test` sends to the collector", () => {
    loadedFrom("https://tags.cnna.io/index.js?appId=a");
    expect(getContext().collector).toBe(PRODUCTION);
  });

  test.each(["true", "1", "false"])("test=%s sends to the test collector", (value) => {
    loadedFrom(`https://tags.cnna.io/index.js?appId=a&test=${value}`);
    expect(getContext().collector).toBe(TESTING);
  });

  test("an empty test= is no test", () => {
    loadedFrom("https://tags.cnna.io/index.js?appId=a&test=");
    expect(getContext().collector).toBe(PRODUCTION);
  });

  test("a query-string collector does not override the configured one", () => {
    loadedFrom("https://tags.cnna.io/index.js?appId=a&collector=//elsewhere.example");
    expect(getContext().collector).toBe(PRODUCTION);
  });
});
