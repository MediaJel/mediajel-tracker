/**
 * What in a custom-tag file a generated tag must not replace.
 *
 * A generated tag is a whole file, and the deploy commits it in place of the file already there,
 * keeping only the assistant's own overrides blocks (the service's `carryBlocks`). That is safe for
 * a file that holds nothing but tag code. Three things in the custom-tag repo's files are not safe,
 * because the generated file cannot carry them over and nothing would say they were gone:
 *
 * - `window.overrides` settings. The factory writes them into almost every app-id file (85 of 90),
 *   and 28 domain files set their own: beacon IDs, environment, version. The generator may not
 *   assign `window.overrides`, so replacing such a file would change the tag's configuration
 *   silently, in production.
 * - `export`s. Other tag files import from 13 of them. An export-less replacement leaves the
 *   importer pointing at nothing, which can break the repo's build, and every later deploy with it.
 * - Imports of other tag files. The file runs another file's tag — an app-id file calling its
 *   domain file's function, for one — and the generator may import only `../libs`, so it cannot.
 *
 * A file like that is the custom-tags team's to change. A tag's configuration has its own way in:
 * the overrides editor, whose block merges into what the file sets instead of replacing it.
 */

const MARK = "mediajel-assistant:overrides";

/** One of the assistant's blocks, markers included: begin and end name the same tag, as the service renders them. */
const BLOCK = new RegExp(`;?/\\* ${MARK} ([A-Za-z0-9._-]+) begin[\\s\\S]*?/\\* ${MARK} \\1 end \\*/`, "g");

/** An assignment to `window.overrides`, to a key of it, or to a property of it — never a read or a comparison. */
const SETS_OVERRIDES = /window\.overrides\s*(?:\[[^\]]*\]\s*|\.[\w$]+\s*)*(?:\|\||&&|\?\?)?=(?!=)/;

/** An export statement of any kind. */
const EXPORTS = /^\s*export\b/m;

/** An import of another tag file, static or dynamic. `../libs` is the generator's own, and not one of these. */
const IMPORTS_TAG_FILES = /(?:\bfrom|\bimport)\s*\(?\s*["'](?:\.\/|\.\.\/(?:domains|app-ids)\/)/;

const CHECKS: [RegExp, string][] = [
  [SETS_OVERRIDES, "it sets window.overrides, the tag's configuration, which a generated file cannot carry over"],
  [EXPORTS, "it exports code that other tag files may import, so replacing it could break the repo's build"],
  [IMPORTS_TAG_FILES, "it runs code from other tag files, which a generated tag may not import"],
];

/**
 * Why a generated tag must not replace this file — empty when it may. The assistant's own blocks
 * do not count: the deploy carries them into the new file. A block whose markers no longer pair
 * is not recognised as one, so what it sets counts as the file's own.
 */
export const replacementBlockers = (content: string): string[] => {
  const own = content.replace(BLOCK, "");
  return CHECKS.filter(([pattern]) => pattern.test(own)).map(([, reason]) => reason);
};
