/**
 * toBase64 (packages/tracker-core/src/utils/base64.ts) names the custom-tag files the tag fetches —
 * `/app-ids/<base64 appId>.js` and `/domains/<base64 hostname>.js` — so it must give exactly what
 * the Buffer call it replaced gave, or every client's custom tags quietly stop loading.
 */
import { describe, expect, test } from "bun:test";

import { toBase64 } from "../src/utils/base64";

const viaBuffer = (text: string) => Buffer.from(text, "utf-8").toString("base64");

describe("toBase64", () => {
  test.each([
    "",
    "a",
    "ab",
    "abc",
    "universal-tag-staging-test",
    "probe-woo",
    "localhost",
    "www.thelandingdispensaries.com",
    "xn--bcher-kva.example",
    "a-b_c.d!e~f*g'h(i)j",
    "spaces and/slashes?&=#%",
    "café",
    "日本語のサイト",
    "🚀 rocket",
  ])("%p matches Buffer", (text) => {
    expect(toBase64(text)).toBe(viaBuffer(text));
  });

  // File names the live CDN serves, from the tag's own requests.
  test.each([
    ["localhost", "bG9jYWxob3N0"],
    ["probe-woo", "cHJvYmUtd29v"],
  ])("%p is %p", (text, expected) => {
    expect(toBase64(text)).toBe(expected);
  });

  test("a lone surrogate answers a name no file has instead of throwing", () => {
    expect(toBase64("\uD800")).toBe("");
  });
});
