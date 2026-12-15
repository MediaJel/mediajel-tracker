/**
 * Which MediaJel services this browser talks to: the assistant service, and the Cognito user pool
 * and app client it signs in with.
 *
 * A build carries one of each, the PLASMO_PUBLIC_* values it was made with. Settings can point one
 * browser somewhere else without a rebuild: staging while a change is tried there, a service
 * running on this machine, or another address under MediaJel's domains. The build's values stay the
 * defaults. An override is kept per browser, and putting the build's value back is one press.
 *
 * Pure: no storage and no `chrome`, so the panel and the background apply the same rules.
 */

export interface Connection {
  /** The assistant service, `<origin>/api/assistant`, with no slash at the end. */
  serviceUrl: string;
  /** The Cognito user pool, `<region>_<id>`. */
  userPoolId: string;
  /** The pool's public app client, the one without a secret. */
  clientId: string;
}

export type ConnectionField = keyof Connection;

/** What Settings saved over the build's values; a field left out is the build's own. */
export type ConnectionOverrides = Partial<Connection>;

/** What the background reports: what is in use, what the build was made with, and what was overridden. */
export interface ConnectionState {
  current: Connection;
  build: Connection;
  overrides: ConnectionOverrides;
}

export type ServiceName = "production" | "staging" | "local" | "custom";

interface KnownService {
  name: Exclude<ServiceName, "custom">;
  label: string;
  url: string;
}

/** The three places the assistant module runs: the addresses `.env.example` lists. */
export const SERVICES: readonly KnownService[] = [
  { name: "production", label: "Production", url: "https://external-service.dmp.cnna.io/api/assistant" },
  { name: "staging", label: "Staging", url: "https://external-service.dmp.mediajel.ninja/api/assistant" },
  { name: "local", label: "Local", url: "http://localhost:3011/api/assistant" },
];

export const FIELDS: readonly ConnectionField[] = ["serviceUrl", "userPoolId", "clientId"];

const trimSlashes = (value: string): string => value.trim().replace(/\/+$/, "");

/**
 * The build's own values. Each `process.env.PLASMO_PUBLIC_*` is written out in full because that is
 * the text Plasmo replaces with the value. Read on every call, so a test can set one first.
 */
export const buildConnection = (): Connection => ({
  serviceUrl: trimSlashes(process.env.PLASMO_PUBLIC_WIDGET_API_URL ?? ""),
  userPoolId: (process.env.PLASMO_PUBLIC_COGNITO_USER_POOL_ID ?? "").trim(),
  clientId: (process.env.PLASMO_PUBLIC_COGNITO_CLIENT_ID ?? "").trim(),
});

export const resolveConnection = (build: Connection, overrides: ConnectionOverrides): Connection => ({
  serviceUrl: overrides.serviceUrl || build.serviceUrl,
  userPoolId: overrides.userPoolId || build.userPoolId,
  clientId: overrides.clientId || build.clientId,
});

// ---- the rules a value must meet --------------------------------------------------------------

/** Hosts that may be reached over plain http: a service running on this machine. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parsed = (value: string): URL | null => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const secureEnough = (url: URL): boolean =>
  url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));

const hasExtras = (url: URL): boolean => Boolean(url.username || url.password || url.search || url.hash);

/** The domains MediaJel's assistant service runs under: production's and staging's. */
const SERVICE_DOMAINS = ["cnna.io", "mediajel.ninja"];

const underServiceDomain = (hostname: string): boolean =>
  SERVICE_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));

/**
 * Whether a host may be sent the signed-in user's ID token, which every call to the service
 * carries. The token comes from the dashboard's own user pool, so only MediaJel's domains, this
 * machine and the build's own host qualify: whoever ran any other address typed here would be
 * handed a working MediaJel sign-in.
 */
const trusted = (url: URL): boolean =>
  LOCAL_HOSTS.has(url.hostname) ||
  underServiceDomain(url.hostname) ||
  url.host === parsed(buildConnection().serviceUrl)?.host;

/** Why an address cannot be the assistant service, or "" when it can. */
export const serviceUrlProblem = (input: string): string => {
  const url = parsed(input.trim());
  if (!url) return "Write the whole address, starting with https://.";
  if (!secureEnough(url)) return "Use https://. Only a service on this machine (localhost) can use http://.";
  if (hasExtras(url)) return "Leave out any user name, password, ? or # part: the address ends at the service's path.";
  if (!trusted(url)) {
    return "Use a MediaJel address, under cnna.io or mediajel.ninja, or one on this machine (localhost). Every call carries your sign-in, so no other host is allowed.";
  }
  return "";
};

/** The address as it is kept and called: origin and path, lower-case host, no slash at the end. */
export const normalizeServiceUrl = (input: string): string => {
  const url = new URL(input.trim());
  return trimSlashes(`${url.origin}${url.pathname}`);
};

/** The shape amazon-cognito-identity-js accepts, which is also where it reads the region from. */
const POOL_ID = /^[\w-]+_[0-9a-zA-Z]+$/;
const POOL_ID_MAX_LENGTH = 55;

export const userPoolIdProblem = (input: string): string => {
  const value = input.trim();
  return value.length <= POOL_ID_MAX_LENGTH && POOL_ID.test(value)
    ? ""
    : "A user pool ID is a region, an underscore and the pool's own ID, like us-east-1_AbC123xyz.";
};

const CLIENT_ID = /^[\w+]{1,128}$/;

export const clientIdProblem = (input: string): string =>
  CLIENT_ID.test(input.trim()) ? "" : "An app client ID is letters and digits, like 1a2b3c4d5e6f7g8h9i0j.";

/** Each field's rule: why a value is refused, and the form it is kept in. */
export const FIELD_RULES: Record<
  ConnectionField,
  { problem(value: string): string; normalize(value: string): string }
> = {
  serviceUrl: { problem: serviceUrlProblem, normalize: normalizeServiceUrl },
  userPoolId: { problem: userPoolIdProblem, normalize: (value) => value.trim() },
  clientId: { problem: clientIdProblem, normalize: (value) => value.trim() },
};

/** The pool's region, read the way the Cognito library reads it: the part before the underscore. */
export const regionOf = (userPoolId: string): string => (userPoolId.includes("_") ? userPoolId.split("_")[0] : "");

// ---- what the panel says about it --------------------------------------------------------------

export const serviceNameOf = (url: string): ServiceName | null => {
  if (!url) return null;
  return SERVICES.find((service) => service.url === url)?.name ?? "custom";
};

export const serviceLabel = (name: ServiceName | null): string => {
  if (!name) return "Not set";
  return SERVICES.find((service) => service.name === name)?.label ?? "Custom";
};

/** The address without its scheme or path, short enough for one line: `external-service.dmp.cnna.io`. */
export const hostOf = (url: string): string => parsed(url)?.host ?? url;

/** A service as a sentence names it: "Staging", or the host of any other address. */
export const serviceWords = (url: string): string => {
  const name = serviceNameOf(url);
  if (!name) return "no service";
  return name === "custom" ? hostOf(url) : serviceLabel(name);
};

/** The service the panel can expect the background to call, before the background has said. */
export const serviceUrlIn = (state: ConnectionState | null): string => (state?.current ?? buildConnection()).serviceUrl;

export const signInOverridden = (state: ConnectionState): boolean =>
  Boolean(state.overrides.userPoolId || state.overrides.clientId);

export const anyOverride = (state: ConnectionState): boolean => FIELDS.some((field) => Boolean(state.overrides[field]));

/** The pool and app client Settings chose over the build's, or null when sign-in is the build's own. */
export const customSignInOf = (state: ConnectionState | null): Pick<Connection, "userPoolId" | "clientId"> | null =>
  state && signInOverridden(state) ? { userPoolId: state.current.userPoolId, clientId: state.current.clientId } : null;

/** A pool and app client as written so far: what is wrong with each, and whether they can be saved. */
export const signInDraft = (draft: Pick<Connection, "userPoolId" | "clientId">, current: Connection) => {
  const problems = { userPoolId: userPoolIdProblem(draft.userPoolId), clientId: clientIdProblem(draft.clientId) };
  const changed = draft.userPoolId.trim() !== current.userPoolId || draft.clientId.trim() !== current.clientId;
  return { problems, changed, savable: changed && !problems.userPoolId && !problems.clientId };
};

export interface ServiceMark {
  /** What the stamp says. */
  label: string;
  /** What it means, for its tooltip and for a screen reader. */
  description: string;
}

const serviceMark = (name: ServiceName, serviceUrl: string): ServiceMark => ({
  label: serviceLabel(name),
  description:
    name === "custom"
      ? `This browser uses the assistant service at ${serviceUrl}.`
      : `This browser uses the ${name} assistant service, ${serviceUrl}.`,
});

/**
 * The letterhead's stamp, there whenever this browser talks to anything but production, so a
 * staging session is never taken for the real one. Production reached with another user pool is
 * marked custom too.
 */
export const markOf = (state: ConnectionState | null): ServiceMark | null => {
  if (!state) return null;
  const name = serviceNameOf(state.current.serviceUrl);
  if (name && name !== "production") return serviceMark(name, state.current.serviceUrl);
  if (!signInOverridden(state)) return null;
  return { label: "Custom", description: `This browser signs in with user pool ${state.current.userPoolId}.` };
};
