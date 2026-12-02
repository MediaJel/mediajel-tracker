import { describe, expect, test } from "bun:test";

// @ts-expect-error — a plain .mjs script, deliberately not part of the TS build.
import { checkBuildEnv } from "../scripts/build-env.mjs";

/**
 * The rules that decide whether a tag build is allowed to produce a bundle.
 *
 * Worth testing rather than trusting, because the thing being prevented is silent: every case below
 * that returns an error would otherwise produce a tag that builds, deploys, loads on a client's
 * page and sends nothing anywhere.
 *
 * Which shapes of collector work is measured, not assumed (apps/e2e runs both tracker versions
 * against a `//host` collector): a host and a protocol-relative `//host` reach the collector on
 * both versions, and a value with a scheme only on version 2. Version 1, the default, puts the
 * page's protocol in front of whatever it is given.
 */

// The names both CircleCI contexts define, with the values the live tag was built with.
const OK = {
  MJ_PRODUCTION_COLLECTOR_URL: "//collector-azsx401.dmp.cnna.io",
  MJ_STAGING_COLLECTOR_URL: "//collector.dmp.mediajel.ninja",
  FRICTIONLESS_CUSTOMTAG_URL: "https://test-custom-tags.cnna.io",
};

describe("what stops a build", () => {
  test("a complete environment passes with nothing to say", () => {
    expect(checkBuildEnv(OK)).toEqual({ errors: [], warnings: [] });
  });

  test("an unset collector is an error, and the message names the variable", () => {
    const { errors } = checkBuildEnv({ ...OK, MJ_PRODUCTION_COLLECTOR_URL: undefined });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("MJ_PRODUCTION_COLLECTOR_URL is not set");
    // The message has to carry the value, or the person reading it in CI has to go and find it.
    expect(errors[0]).toContain("MJ_PRODUCTION_COLLECTOR_URL=//collector-azsx401.dmp.cnna.io");
  });

  test("an unset test collector is an error too: test=true traffic would have nowhere to go", () => {
    const { errors } = checkBuildEnv({ ...OK, MJ_STAGING_COLLECTOR_URL: undefined });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("MJ_STAGING_COLLECTOR_URL is not set");
    expect(errors[0]).toContain("MJ_STAGING_COLLECTOR_URL=//collector.dmp.mediajel.ninja");
  });

  test("both unset is two errors, one per variable", () => {
    const { errors } = checkBuildEnv({
      ...OK,
      MJ_PRODUCTION_COLLECTOR_URL: undefined,
      MJ_STAGING_COLLECTOR_URL: undefined,
    });

    expect(errors).toHaveLength(2);
  });

  // The names a July rename introduced, which the STAGING context still holds. Nothing reads them,
  // so they must not satisfy the check, and the message says so.
  test("COLLECTOR_URL and TEST_COLLECTOR_URL do not stand in for the collectors", () => {
    const { errors } = checkBuildEnv({
      COLLECTOR_URL: "//collector-azsx401.dmp.cnna.io",
      TEST_COLLECTOR_URL: "//collector.dmp.mediajel.ninja",
      FRICTIONLESS_CUSTOMTAG_URL: OK.FRICTIONLESS_CUSTOMTAG_URL,
    });

    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("COLLECTOR_URL and TEST_COLLECTOR_URL are not read");
  });

  describe.each(["MJ_PRODUCTION_COLLECTOR_URL", "MJ_STAGING_COLLECTOR_URL"])("%s", (name) => {
    test("whitespace is not a value", () => {
      expect(checkBuildEnv({ ...OK, [name]: "   " }).errors).toHaveLength(1);
    });

    // `echo "MJ_PRODUCTION_COLLECTOR_URL=${SOME_UNSET_VAR}"` and friends: set, non-empty, and still nothing.
    test.each(["undefined", "null", "false", "0", '""'])(
      "the literal %p is a templating accident, not a collector",
      (value) => {
        const { errors } = checkBuildEnv({ ...OK, [name]: value });

        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("templating accident");
      },
    );

    // Both of these reach the collector on both tracker versions. A collector variable in the STAGING
    // context held the bare host for months; a rule that refused it stopped every staging deploy.
    test.each([
      "//host.example",
      "host.example",
      "collector.dmp.mediajel.ninja",
      "//localhost:4330",
      "localhost:4330",
      "127.0.0.1:4330",
    ])("%p is accepted", (value) => {
      expect(checkBuildEnv({ ...OK, [name]: value }).errors).toEqual([]);
    });

    // A scheme reads like the careful choice and silences every version 1 tag — the default.
    test.each(["https://host.example", "http://host.example", "http://localhost:4330"])(
      "%p is refused: tracker version 1 would post to <protocol>://<protocol>//…",
      (value) => {
        const { errors } = checkBuildEnv({ ...OK, [name]: value });

        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("version 1");
        // The message says what to write instead.
        expect(errors[0]).toContain(`//${value.replace(/^https?:\/\//, "")}`);
      },
    );

    // The tag adds /analytics/track itself, so anything after the host is a mistake; and a word
    // with no dot is somebody's environment name, not a host.
    test.each(["host.example/", "//host.example/collect", "collector", "host example.com"])(
      "%p is refused: not a host",
      (value) => {
        const { errors } = checkBuildEnv({ ...OK, [name]: value });

        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("not a collector host");
      },
    );
  });
});

describe("what only warns", () => {
  test("no custom tag URL is a warning, because the build is still a working tag", () => {
    const { errors, warnings } = checkBuildEnv({ ...OK, FRICTIONLESS_CUSTOMTAG_URL: undefined });

    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("loads no custom tags");
  });
});
