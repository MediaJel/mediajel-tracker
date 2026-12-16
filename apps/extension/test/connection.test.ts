import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { Storage } from "@plasmohq/storage";

import type { AuthSession } from "~/auth/cognito";
import { handle } from "~/background/handle";
import type { BridgeDown } from "~/bridge/protocol";
import {
  Connection,
  ConnectionOverrides,
  ConnectionState,
  clientIdProblem,
  customSignInOf,
  markOf,
  normalizeServiceUrl,
  regionOf,
  resolveConnection,
  serviceNameOf,
  serviceUrlProblem,
  serviceWords,
  signInDraft,
  userPoolIdProblem,
} from "~/lib/connection";
import { checkAccess } from "~/service/client";
import { readSession, writeSession } from "~/store/auth";
import { readConnection, writeConnection } from "~/store/connection";
import { CONNECTION_KEY } from "~/store/keys";
import { clearExtensionStorage } from "./setup";

/**
 * Pointing one browser at another assistant service, or another user pool, without a rebuild.
 *
 * What has to hold: the build's values are the defaults and come back on a reset; a value is refused
 * before it is kept, not after it breaks a call; the client calls the service Settings chose; and a
 * new pool ends the session it never issued, while a new service keeps it.
 */

const PRODUCTION = "https://external-service.dmp.cnna.io/api/assistant";
const STAGING = "https://external-service.dmp.mediajel.ninja/api/assistant";
const LOCAL = "http://localhost:3001/api/assistant";
const POOL = "us-east-1_vilv2LvwU";
const CLIENT = "6g7p5mp970gbs3dsfujmg6q2c5";
const OTHER_POOL = "us-east-2_Q7bNwLx4e";

/** The build every test here runs as, with the slash a careless env file leaves on the end. */
const BUILD_ENV = {
  PLASMO_PUBLIC_WIDGET_API_URL: `${PRODUCTION}/`,
  PLASMO_PUBLIC_COGNITO_USER_POOL_ID: POOL,
  PLASMO_PUBLIC_COGNITO_CLIENT_ID: CLIENT,
} as const;
type BuildName = keyof typeof BUILD_ENV;

// Every test file shares one process, so the values this file sets are put back after each test.
let saved: Partial<Record<BuildName, string>> = {};
const setBuild = (values: Partial<Record<BuildName, string>>): void => {
  for (const [name, value] of Object.entries(values)) process.env[name] = value;
};

const originalFetch = globalThis.fetch;

beforeEach(() => {
  clearExtensionStorage();
  saved = Object.fromEntries(Object.keys(BUILD_ENV).map((name) => [name, process.env[name]]));
  setBuild(BUILD_ENV);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const BUILD: Connection = { serviceUrl: PRODUCTION, userPoolId: POOL, clientId: CLIENT };
const stateWith = (overrides: ConnectionOverrides): ConnectionState => ({
  current: resolveConnection(BUILD, overrides),
  build: BUILD,
  overrides,
});

describe("the rules a value must meet", () => {
  test("a service is https, or plain http only on this machine", () => {
    expect(serviceUrlProblem(STAGING)).toBe("");
    expect(serviceUrlProblem(LOCAL)).toBe("");
    expect(serviceUrlProblem("http://127.0.0.1:3001/api/assistant")).toBe("");
    expect(serviceUrlProblem("http://assistant.example.com/api/assistant")).toContain("Use https://");
    expect(serviceUrlProblem("ftp://assistant.example.com/api/assistant")).toContain("Use https://");
  });

  test("a service address is a whole address, with no sign-in, query or fragment in it", () => {
    expect(serviceUrlProblem("external-service.dmp.cnna.io/api/assistant")).toContain("Write the whole address");
    expect(serviceUrlProblem("")).toContain("Write the whole address");
    expect(serviceUrlProblem("https://a.example/api/assistant?debug=1")).toContain("Leave out");
    expect(serviceUrlProblem("https://a.example/api/assistant#health")).toContain("Leave out");
    expect(serviceUrlProblem("https://user:secret@a.example/api/assistant")).toContain("Leave out");
  });

  test("a service is MediaJel's, this machine's or the build's own, because every call carries the user's token", () => {
    expect(serviceUrlProblem("https://external-service-pr-12.dmp.mediajel.ninja/api/assistant")).toBe("");
    expect(serviceUrlProblem("https://cnna.io/api/assistant")).toBe("");
    expect(serviceUrlProblem("https://assistant.example.com/api/assistant")).toContain("Use a MediaJel address");
    expect(serviceUrlProblem("https://external-service.dmp.cnna.io.example.com/api/assistant")).toContain(
      "Use a MediaJel address",
    );
    expect(serviceUrlProblem("https://othercnna.io/api/assistant")).toContain("Use a MediaJel address");
    setBuild({ PLASMO_PUBLIC_WIDGET_API_URL: "https://assistant.example.com/api/assistant" });
    expect(serviceUrlProblem("https://assistant.example.com/api/assistant")).toBe("");
  });

  test("an address is kept the way it is called: lower-case host, no slash at the end", () => {
    expect(normalizeServiceUrl("  https://External-Service.DMP.mediajel.ninja/api/assistant/// ")).toBe(STAGING);
    expect(normalizeServiceUrl("http://localhost:3001/api/assistant/")).toBe(LOCAL);
  });

  test("a user pool ID is the shape the Cognito library accepts, and its region is what comes before the underscore", () => {
    expect(userPoolIdProblem(POOL)).toBe("");
    expect(userPoolIdProblem(`  ${OTHER_POOL} `)).toBe("");
    expect(userPoolIdProblem("vilv2LvwU")).not.toBe("");
    expect(userPoolIdProblem("us-east-1_")).not.toBe("");
    expect(userPoolIdProblem("us-east-1_vilv2 LvwU")).not.toBe("");
    expect(regionOf(OTHER_POOL)).toBe("us-east-2");
    expect(regionOf("vilv2LvwU")).toBe("");
  });

  test("an app client ID is letters and digits", () => {
    expect(clientIdProblem(CLIENT)).toBe("");
    expect(clientIdProblem("")).not.toBe("");
    expect(clientIdProblem("6g7p5mp970 gbs3dsfujmg6q2c5")).not.toBe("");
  });
});

describe("what the panel says about a connection", () => {
  test("a known service by its name, any other by its host", () => {
    expect(serviceNameOf(PRODUCTION)).toBe("production");
    expect(serviceNameOf(LOCAL)).toBe("local");
    expect(serviceNameOf("https://assistant.example.com/api/assistant")).toBe("custom");
    expect(serviceNameOf("")).toBeNull();
    expect(serviceWords(STAGING)).toBe("Staging");
    expect(serviceWords("https://assistant.example.com/api/assistant")).toBe("assistant.example.com");
    expect(serviceWords("")).toBe("no service");
  });

  test("the letterhead is stamped for anything but production, and for production through another pool", () => {
    expect(markOf(null)).toBeNull();
    expect(markOf(stateWith({}))).toBeNull();
    expect(markOf(stateWith({ serviceUrl: STAGING }))?.label).toBe("Staging");
    expect(markOf(stateWith({ serviceUrl: LOCAL }))?.label).toBe("Local");
    const custom = markOf(stateWith({ serviceUrl: "https://assistant.example.com/api/assistant" }));
    expect(custom?.label).toBe("Custom");
    expect(custom?.description).toContain("https://assistant.example.com/api/assistant");
    const pool = markOf(stateWith({ userPoolId: OTHER_POOL }));
    expect(pool?.label).toBe("Custom");
    expect(pool?.description).toContain(OTHER_POOL);
  });

  test("the sign-in screen names a pool and app client only when Settings chose them", () => {
    expect(customSignInOf(null)).toBeNull();
    expect(customSignInOf(stateWith({ serviceUrl: STAGING }))).toBeNull();
    expect(customSignInOf(stateWith({ clientId: "1a2b3c4d5e6f7g8h9i0j" }))).toEqual({
      userPoolId: POOL,
      clientId: "1a2b3c4d5e6f7g8h9i0j",
    });
  });

  test("a sign-in draft saves only when it changes something and both values pass", () => {
    expect(signInDraft({ userPoolId: POOL, clientId: CLIENT }, BUILD)).toMatchObject({
      changed: false,
      savable: false,
    });
    expect(signInDraft({ userPoolId: ` ${POOL} `, clientId: CLIENT }, BUILD).savable).toBe(false);
    const refused = signInDraft({ userPoolId: "vilv2LvwU", clientId: CLIENT }, BUILD);
    expect(refused.savable).toBe(false);
    expect(refused.problems.userPoolId).not.toBe("");
    expect(signInDraft({ userPoolId: OTHER_POOL, clientId: CLIENT }, BUILD)).toMatchObject({
      changed: true,
      savable: true,
    });
  });
});

describe("this browser's overrides", () => {
  test("nothing set reads as the build's own values", async () => {
    const state = await readConnection();
    expect(state.current).toEqual(BUILD);
    expect(state.build).toEqual(BUILD);
    expect(state.overrides).toEqual({});
  });

  test("an address is kept normalized, and used", async () => {
    const { state } = await writeConnection({
      serviceUrl: "https://External-Service.dmp.mediajel.ninja/api/assistant/",
    });
    expect(state.current.serviceUrl).toBe(STAGING);
    expect((await readConnection()).overrides).toEqual({ serviceUrl: STAGING });
  });

  test("a value that matches the build is not kept, so the next build's value applies", async () => {
    await writeConnection({ serviceUrl: `${PRODUCTION}/`, userPoolId: POOL });
    expect((await readConnection()).overrides).toEqual({});
  });

  test("an empty value goes back to the build's", async () => {
    await writeConnection({ serviceUrl: STAGING, userPoolId: OTHER_POOL });
    const { state } = await writeConnection({ serviceUrl: "" });
    expect(state.current).toEqual({ ...BUILD, userPoolId: OTHER_POOL });
    expect(state.overrides).toEqual({ userPoolId: OTHER_POOL });
  });

  test("a refused value refuses the whole change, and saves none of it", async () => {
    await expect(writeConnection({ serviceUrl: STAGING, userPoolId: "vilv2LvwU" })).rejects.toThrow(
      "A user pool ID is a region",
    );
    await expect(writeConnection({ serviceUrl: "http://assistant.example.com/api" })).rejects.toThrow("Use https://");
    await expect(writeConnection({ serviceUrl: "https://assistant.example.com/api/assistant" })).rejects.toThrow(
      "Use a MediaJel address",
    );
    expect((await readConnection()).overrides).toEqual({});
  });

  test("a stored value that breaks the rules reads as the build's", async () => {
    await new Storage({ area: "local" }).set(CONNECTION_KEY, {
      serviceUrl: "http://assistant.example.com/api/assistant",
      userPoolId: 42,
      clientId: "1a2b3c4d5e6f7g8h9i0j",
    });
    const state = await readConnection();
    expect(state.overrides).toEqual({ clientId: "1a2b3c4d5e6f7g8h9i0j" });
    expect(state.current.serviceUrl).toBe(PRODUCTION);
  });

  test("a change says whether it moved sign-in to another pool or app client", async () => {
    expect((await writeConnection({ serviceUrl: STAGING })).signInChanged).toBe(false);
    expect((await writeConnection({ userPoolId: OTHER_POOL })).signInChanged).toBe(true);
    expect((await writeConnection({ clientId: "1a2b3c4d5e6f7g8h9i0j" })).signInChanged).toBe(true);
    expect((await writeConnection({ userPoolId: OTHER_POOL })).signInChanged).toBe(false);
  });
});

describe("the background", () => {
  const send = async (_tabId: number, _message: BridgeDown): Promise<boolean> => true;
  const push = (): void => undefined;
  const SESSION: AuthSession = {
    idToken: "id-token",
    refreshToken: "refresh-token",
    expiresAt: Date.now() + 3_600_000,
    identity: { username: "j.doe", email: "j.doe@mediajel.com", name: "Jordan Doe" },
  };

  test("answers what is in use", async () => {
    await writeConnection({ serviceUrl: STAGING });
    expect(await handle({ type: "connection/read" }, send, push)).toEqual(await readConnection());
  });

  test("a new pool ends the session it never issued, and says so", async () => {
    await writeSession(SESSION);
    const answer = await handle({ type: "connection/write", patch: { userPoolId: OTHER_POOL } }, send, push);
    expect(answer).toMatchObject({ signedOut: true, state: { current: { userPoolId: OTHER_POOL } } });
    expect(await readSession()).toBeNull();
  });

  test("a new service keeps the session: the same pool's token goes with it", async () => {
    await writeSession(SESSION);
    const answer = await handle({ type: "connection/write", patch: { serviceUrl: STAGING } }, send, push);
    expect(answer).toMatchObject({ signedOut: false });
    expect(await readSession()).not.toBeNull();
  });

  test("a new pool with nobody signed in sends nobody to sign in", async () => {
    const answer = await handle({ type: "connection/write", patch: { userPoolId: OTHER_POOL } }, send, push);
    expect(answer).toMatchObject({ signedOut: false });
  });
});

describe("the client", () => {
  const token = async (): Promise<string> => "id-token-123";
  const health = { ok: true, model: "gpt-5.5", user: { username: "j.doe", email: "j.doe@mediajel.com" } };

  const record = (): string[] => {
    const urls: string[] = [];
    globalThis.fetch = (async (input: string) => {
      urls.push(String(input));
      return new Response(JSON.stringify(health), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    return urls;
  };

  test("calls the build's service until Settings chooses another, then that one", async () => {
    const urls = record();
    await checkAccess(token);
    await writeConnection({ serviceUrl: STAGING });
    await checkAccess(token);
    expect(urls).toEqual([`${PRODUCTION}/health`, `${STAGING}/health`]);
  });

  test("never sends the token to a host Settings refuses, even one already in storage", async () => {
    await new Storage({ area: "local" }).set(CONNECTION_KEY, {
      serviceUrl: "https://assistant.example.com/api/assistant",
    });
    const urls = record();
    await checkAccess(token);
    expect(urls).toEqual([`${PRODUCTION}/health`]);
  });

  test("with no service anywhere, says so instead of calling", async () => {
    setBuild({ PLASMO_PUBLIC_WIDGET_API_URL: "" });
    const urls = record();
    await expect(checkAccess(token)).rejects.toThrow("There is no assistant service URL to call.");
    expect(urls).toEqual([]);
  });
});
