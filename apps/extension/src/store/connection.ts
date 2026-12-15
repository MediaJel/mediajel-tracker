import { Storage } from "@plasmohq/storage";

import {
  Connection,
  ConnectionField,
  ConnectionOverrides,
  ConnectionState,
  FIELDS,
  FIELD_RULES,
  buildConnection,
  resolveConnection,
} from "~/lib/connection";
import { CONNECTION_KEY } from "~/store/keys";

/**
 * The services this browser was pointed at, over the build's own.
 *
 * Only what Settings overrode is stored, and a value that matches the build is not kept, so a
 * rebuild's new value is the one that applies wherever nobody chose otherwise. The background reads
 * this before every call to the service and every sign-in, so a change applies to the next one.
 */

const area = new Storage({ area: "local" });

/** Only well-formed strings survive a read: anything else stored here is the build's value again. */
const sanitize = (stored: unknown): ConnectionOverrides => {
  const record = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>;
  const kept = FIELDS.flatMap((field) => {
    const value = record[field];
    return typeof value === "string" && value && !FIELD_RULES[field].problem(value) ? [[field, value]] : [];
  });
  return Object.fromEntries(kept) as ConnectionOverrides;
};

const stateOf = (overrides: ConnectionOverrides): ConnectionState => {
  const build = buildConnection();
  return { current: resolveConnection(build, overrides), build, overrides };
};

export const readConnection = async (): Promise<ConnectionState> =>
  stateOf(sanitize(await area.get<ConnectionOverrides>(CONNECTION_KEY)));

/** What the background calls the service and Cognito with. */
export const currentConnection = async (): Promise<Connection> => (await readConnection()).current;

/** One field's next override: none when it is cleared or matches the build. Throws the rule's words when refused. */
const nextValue = (field: ConnectionField, value: string, build: Connection): string => {
  if (!value.trim()) return "";
  const problem = FIELD_RULES[field].problem(value);
  if (problem) throw new Error(problem);
  const normalized = FIELD_RULES[field].normalize(value);
  return normalized === build[field] ? "" : normalized;
};

/** The overrides after a patch; a field the patch leaves out keeps what it had. */
const merged = (before: ConnectionState, patch: ConnectionOverrides): ConnectionOverrides => {
  const entries = FIELDS.map((field) => {
    const value = patch[field];
    return [field, value === undefined ? (before.overrides[field] ?? "") : nextValue(field, value, before.build)];
  });
  return Object.fromEntries(entries.filter(([, value]) => value)) as ConnectionOverrides;
};

export interface ConnectionChange {
  state: ConnectionState;
  /** The pool or the app client changed, so a session from before belongs to a pool not in use. */
  signInChanged: boolean;
}

/**
 * Saves a patch: a field given as "" goes back to the build's value. A refused value refuses the
 * whole patch, so a half-applied change is never saved.
 */
export const writeConnection = async (patch: ConnectionOverrides): Promise<ConnectionChange> => {
  const before = await readConnection();
  const overrides = merged(before, patch);
  await area.set(CONNECTION_KEY, overrides);
  const state = stateOf(overrides);
  const signInChanged =
    state.current.userPoolId !== before.current.userPoolId || state.current.clientId !== before.current.clientId;
  return { state, signInChanged };
};
