import { describe, expect, test } from "bun:test";

import { cdnUrl } from "@mediajel/assistant-core/deploy/cdn";
import { replacementBlockers } from "@mediajel/assistant-core/deploy/replace";
import { commitMessage, deployTargets, targetPath } from "@mediajel/assistant-core/deploy/targets";

/**
 * What is left here after the commit moved server-side: the naming, which has to match what
 * the tag fetches byte for byte, and the message convention the repo's history is read by.
 * The GitHub call itself is tested in mediajel-serverless, where the credential now lives.
 */

describe("commitMessage", () => {
  test("matches the factory's byte-for-byte convention, create and update", () => {
    expect(
      commitMessage({
        update: false,
        kind: "domain",
        name: "www.example.com",
        actor: { name: "Jane", email: "jane@mediajel.com" },
      }),
    ).toBe("Add domain tag www.example.com\n\nCreated by: Jane (jane@mediajel.com)");
    expect(
      commitMessage({ update: true, kind: "app-id", name: "acme-1", actor: { name: "Jane", email: "j@m.com" } }),
    ).toBe("Update app-id tag acme-1\n\nUpdated by: Jane (j@m.com)");
  });
});

describe("deployTargets", () => {
  test("names the domain file after the live hostname and the app-id file after the app id", () => {
    const targets = deployTargets("shop.terpsstation.com", "acme-1");
    expect(targets.domain).toEqual({
      kind: "domain",
      name: "shop.terpsstation.com",
      path: "src/domains/shop.terpsstation.com.ts",
    });
    expect(targets.appId).toEqual({ kind: "app-id", name: "acme-1", path: "src/app-ids/acme-1.ts" });
  });

  test("offers no app-id target when the tag has no app id", () => {
    expect(deployTargets("www.example.com", "").appId).toBeNull();
  });

  test("targetPath is the one place either folder is spelled", () => {
    expect(targetPath("domain", "a.com")).toBe("src/domains/a.com.ts");
    expect(targetPath("app-id", "b")).toBe("src/app-ids/b.ts");
  });
});

describe("cdnUrl", () => {
  test("builds the exact base64-with-padding URL the tag fetches", () => {
    expect(cdnUrl("https://cdn.test", "domain", "www.example.com")).toBe(
      `https://cdn.test/domains/${btoa("www.example.com")}.js`,
    );
    expect(cdnUrl("https://cdn.test", "app-id", "acme-1")).toBe(`https://cdn.test/app-ids/${btoa("acme-1")}.js`);
  });

  test("returns null without a CDN base rather than building a broken URL", () => {
    expect(cdnUrl("", "domain", "www.example.com")).toBeNull();
  });
});

describe("replacementBlockers", () => {
  /** The assistant's own overrides block, as the service renders it (markers verbatim, body cut down). */
  const block = (appId: string): string =>
    `;/* mediajel-assistant:overrides ${appId} begin\n * The tag configuration for ${appId}.\n */\n` +
    `(function () {\n  try {\n    window.overrides = {};\n  } catch (error) {}\n})();\n` +
    `/* mediajel-assistant:overrides ${appId} end */\n`;

  /** The shape the generator writes: allowlisted imports, one named function, called on the last line. */
  const GENERATED = [
    `import { isTrackTransLoaded } from "../libs/utils/is-trackTrans-loaded";`,
    ``,
    `const shop = () => {`,
    `  isTrackTransLoaded(() => {`,
    `    if (window.overrides && window.overrides.environment === "dutchie") return;`,
    `    window.trackTrans({ id: "1", total: 1, items: [] });`,
    `  });`,
    `};`,
    `shop();`,
  ].join("\n");

  test("a file with only tag code in it can be replaced, reads of window.overrides included", () => {
    expect(replacementBlockers(GENERATED)).toEqual([]);
    expect(replacementBlockers("")).toEqual([]);
  });

  test("the assistant's own blocks do not count: the deploy carries them into the new file", () => {
    expect(replacementBlockers(GENERATED + "\n" + block("acme-1") + block("acme-2"))).toEqual([]);
  });

  test("a file that sets window.overrides holds the tag's configuration, in every way the repo writes it", () => {
    const factory = [
      `const override_814b0aa1 = () => {`,
      `  window.overrides = {};`,
      `  const overrides = { "s2.pv": "12345", "s2.tr": "67890", environment: "dutchie" };`,
      `  window.overrides = overrides;`,
      `};`,
      `override_814b0aa1();`,
    ].join("\n");
    for (const content of [
      factory,
      `window.overrides["FreedomMarket"] = overrides;`,
      `window.overrides.environment = "jane";`,
    ]) {
      expect(replacementBlockers(content)).toEqual([expect.stringContaining("window.overrides")]);
    }
  });

  test("an assignment in a block whose markers no longer pair is the file's own, and counts", () => {
    const broken = block("acme-1").replace("/* mediajel-assistant:overrides acme-1 end */", "");
    expect(replacementBlockers(broken)).toEqual([expect.stringContaining("window.overrides")]);
  });

  test("a file that exports code, which other tag files may import", () => {
    for (const content of [`export const nirs = () => {};\nnirs();`, `const a = 1;\nexport { a };`]) {
      expect(replacementBlockers(content)).toEqual([expect.stringContaining("export")]);
    }
    expect(replacementBlockers(`const exported = 1; // not an export`)).toEqual([]);
  });

  test("a file that runs another tag file's code, which a generated tag may not import", () => {
    for (const content of [
      `import { nirs } from "../domains/www.nirs.org";\nnirs();`,
      `import hospice from '../app-ids/61a8a999-0000';`,
      `import { helper } from "./shared";`,
    ]) {
      expect(replacementBlockers(content)).toEqual([expect.stringContaining("other tag files")]);
    }
  });

  test("every reason is named once, in a fixed order", () => {
    const all = `import { nirs } from "../domains/www.nirs.org";\nwindow.overrides = {};\nexport const a = nirs;\nexport const b = 2;`;
    const reasons = replacementBlockers(all);
    expect(reasons).toHaveLength(3);
    expect(reasons[0]).toContain("window.overrides");
    expect(reasons[1]).toContain("export");
    expect(reasons[2]).toContain("other tag files");
  });
});
