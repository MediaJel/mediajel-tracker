import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * The assistant service carries two deliberate copies of this package's code, and this file makes
 * sure they stay copies rather than becoming variants.
 *
 * The service is amplication-nestjs-microservices' external-service
 * (`apps/external-service/src/features/integrations-assistant/`). That repo cannot import this
 * package, so it carries its own:
 *
 *   rewrite-imports  — the extension rewrites a tag to VERIFY it on the page; the service rewrites the
 *                      same tag to PARSE-CHECK it before committing. If those two disagree, a file can
 *                      verify clean in the browser and still be refused at deploy, or — far worse —
 *                      pass the deploy gate on a parser the operator never ran. The allowlist is a
 *                      security boundary; two allowlists is a hole.
 *
 *   GenerationSchema — the service produces it, the extension parses it. A field added on one side is
 *                      a generate that succeeds on the server and is rejected in the panel as "does
 *                      not match the tag contract".
 *
 * If this fails: do not edit one side to match. Decide which is correct, change both repos, and say
 * in each commit why they moved together.
 *
 * Where the service's copies come from, first found wins:
 *
 *   1. AMPLICATION_REPO — a directory laid out like that repo. The extension's CI downloads the two
 *      files from its `master`, which is what production runs, into one (.github/workflows/extension.yml).
 *   2. A checkout of amplication-nestjs-microservices beside a folder above this one, as it stands on
 *      whatever branch it has out. Walking up finds it from a worktree too.
 *
 * With neither, the comparison is skipped, and says so: it cannot pass on files it never read.
 */

const SERVICE = "apps/external-service/src/features/integrations-assistant";
const CORE = join(__dirname, "../src");

/** The service's checkout, or undefined when there is none to read. */
const serviceRoot = (): string | undefined => {
  if (process.env.AMPLICATION_REPO) return process.env.AMPLICATION_REPO;
  for (let dir = __dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const checkout = join(dir, "amplication-nestjs-microservices");
    if (existsSync(join(checkout, SERVICE))) return checkout;
  }
  return undefined;
};

const ROOT = serviceRoot();
if (!ROOT) {
  console.warn(
    "  server-contract: skipped. No AMPLICATION_REPO and no amplication-nestjs-microservices checkout " +
      "nearby, so the service's import allowlist and output schema were NOT compared with this package's.",
  );
}

/**
 * Read a copy, ignoring which symbols each side chooses to export.
 *
 * The export surface legitimately differs — this package publishes these to the extension, the
 * service keeps all but two of them internal — and that difference is not drift. Anything else
 * changing is.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/^export (?=const |interface |type )/gm, "");

/** Everything after the file's own header comment — the copies differ only in that header. */
const body = (source: string, marker: string): string => {
  // A missing marker would compare the two files' last characters, which passes on anything.
  expect(source.indexOf(marker)).toBeGreaterThan(-1);
  return source.slice(source.indexOf(marker));
};

/** One exported const declaration, by name — object literal or call, either terminator. */
const block = (source: string, name: string): string => {
  // The name may carry a type annotation before the `=`, so match the declaration only.
  // `read` has already stripped the `export ` prefixes.
  const start = source.indexOf(`const ${name}`);
  expect(start).toBeGreaterThan(-1);
  const ends = ["\n});", "\n};"].map((t) => source.indexOf(t, start)).filter((i) => i > start);
  expect(ends.length).toBeGreaterThan(0);
  const end = Math.min(...ends);
  return source.slice(start, source.indexOf(";", end) + 1);
};

const service = (path: string): string => read(join(ROOT ?? "", SERVICE, path));

describe.skipIf(!ROOT)("the copies the assistant service carries", () => {
  test("rewrite-imports is byte-identical to the one the extension verifies with", () => {
    const theirs = service("services/rewrite-imports.ts");
    const mine = read(join(CORE, "verify/rewrite-imports.ts"));

    expect(body(theirs, "/** The only specifiers")).toBe(body(mine, "/** The only specifiers"));
  });

  test("the import allowlist itself has not drifted — it is the security boundary", () => {
    const theirs = service("services/rewrite-imports.ts");
    const mine = read(join(CORE, "verify/rewrite-imports.ts"));

    expect(block(theirs, "IMPORT_ALLOWLIST")).toBe(block(mine, "IMPORT_ALLOWLIST"));
  });

  test("GenerationSchema is byte-identical to the one the extension parses with", () => {
    const theirs = service("dto/generate.dto.ts");
    const mine = read(join(CORE, "ai/schema.ts"));

    expect(block(theirs, "GenerationSchema")).toBe(block(mine, "GenerationSchema"));
  });
});
