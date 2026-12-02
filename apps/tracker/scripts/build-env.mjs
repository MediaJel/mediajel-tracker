/**
 * What a tag build must be told before it is allowed to produce a bundle.
 *
 * The tag resolves its collector at BUILD time —
 * `(params.test ? process.env.MJ_STAGING_COLLECTOR_URL : process.env.MJ_PRODUCTION_COLLECTOR_URL) || ""`
 * in packages/tracker-core/src/utils/get-context.ts, which Parcel inlines. The `|| ""` is the problem
 * this file exists for: an unset variable does not fail anything. It produces a tag that loads
 * normally, throws nothing, logs nothing unusual, and posts every event to `http://analytics/track`
 * — because the Snowplow SDK reads an empty endpoint as the HOST — where it dies with
 * ERR_NAME_NOT_RESOLVED. Measured, not guessed; see apps/e2e/tests/collector.spec.ts.
 *
 * It has happened: b8b29f56 fixed turbo's strict env mode dropping the collector after the v2
 * tracker had already shipped a null collector to staging. A build is the last place that can
 * notice, so it notices here.
 *
 * Kept separate from run-parcel.mjs so it can be tested without spawning Parcel.
 */

/**
 * A collector is a host, written `collector.example.com` or `//collector.example.com`, with an
 * optional port and nothing after it: the tag adds /analytics/track itself. Both spellings reach the
 * collector on both tracker versions (measured: apps/e2e runs v1 and v2 against `//host`). A name
 * without a dot is only a host if it is localhost — otherwise it is a word such as "production".
 */
const HOST = /^(?:localhost|(?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d{1,5})?$/i;

/** `http://`, `https://` or any other scheme in front of the host. */
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** The shapes a templating or CI accident leaves behind, which are not "unset" but are not a URL. */
const NOT_A_VALUE = new Set(["undefined", "null", "false", "0", '""', "''"]);

/**
 * Why `value` cannot be a collector, or null when it can.
 *
 * A scheme is refused although tracker version 2 accepts one, because version 1 — the default, so
 * most tags on client sites — puts the page's own protocol in front of whatever it is given.
 * `https://host` becomes `https://https://host`, which a browser reads as the host "https", and
 * every event is lost while version 2 tags (and a test suite that only runs those) look healthy.
 */
const shapeProblem = (name, value) => {
  if (SCHEME.test(value)) {
    const host = value.replace(SCHEME, "").replace(/\/.*$/, "");
    return (
      `${name} is "${value}", which starts with a scheme.\n` +
      "  Tags on tracker version 1 — the default — put the page's protocol in front of the collector\n" +
      `  themselves, so they would post to https://${value.replace("://", "//")}/analytics/track and nothing would\n` +
      "  arrive, while version 2 tags kept working. Write it without the scheme:\n" +
      `    ${name}=//${host}`
    );
  }
  if (!HOST.test(value.replace(/^\/\//, ""))) {
    return (
      `${name} is "${value}", which is not a collector host.\n` +
      "  Expected a host and nothing after it, as //collector.example.com or collector.example.com\n" +
      "  (the tag adds /analytics/track itself)."
    );
  }
  return null;
};

/**
 * The collectors baked into every build, what each is for, and the value the live tag was built
 * with, so an error can say exactly what to set. The names are the ones the tag has always read and
 * that both CircleCI contexts (STAGING and PRODUCTION) define, each with its own values.
 */
const COLLECTORS = [
  {
    name: "MJ_PRODUCTION_COLLECTOR_URL",
    why:
      "It is where every tag this build produces sends its events, unless loaded with `test`.\n" +
      "  Nothing else tells the tag, and an unset one does not fail — it ships a tag that posts to\n" +
      "  http://analytics/track and is never heard from again. Refusing to build rather than hand you that.",
    production: "//collector-azsx401.dmp.cnna.io",
  },
  {
    name: "MJ_STAGING_COLLECTOR_URL",
    why:
      "It is where a tag loaded with `test` sends its events, which keeps test traffic out of\n" +
      "  production data. Unset, every test=true tag on a client's site would post to\n" +
      "  http://analytics/track and vanish. Refusing to build rather than hand you that.",
    production: "//collector.dmp.mediajel.ninja",
  },
];

/** What is wrong with one collector variable, or null when it is usable. */
const collectorProblem = ({ name, why, production }, env) => {
  const value = (env[name] ?? "").trim();
  if (!value) {
    return (
      `${name} is not set.\n  ${why}\n` +
      `  The live tag was built with ${name}=${production}\n` +
      "  In CircleCI it comes from the context the job uses (PRODUCTION or STAGING), which both define it.\n" +
      "  COLLECTOR_URL and TEST_COLLECTOR_URL are not read."
    );
  }
  if (NOT_A_VALUE.has(value)) {
    return `${name} is the literal string "${value}", which is a templating accident, not a collector.`;
  }
  return shapeProblem(name, value);
};

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ errors: string[], warnings: string[] }}
 */
export const checkBuildEnv = (env) => {
  const errors = COLLECTORS.map((collector) => collectorProblem(collector, env)).filter(Boolean);
  const warnings = [];

  const customTags = (env.FRICTIONLESS_CUSTOMTAG_URL ?? "").trim();
  if (!customTags) {
    // Not fatal: a tag without it is a working tag that simply loads no custom tags. Said out loud
    // because the loader is compiled out entirely, so nothing downstream can tell it was wanted.
    warnings.push(
      "FRICTIONLESS_CUSTOMTAG_URL is not set, so this build loads no custom tags at all —\n" +
        "  the loader is compiled out, and nothing at runtime will say so.",
    );
  }

  return { errors, warnings };
};
