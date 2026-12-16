import { useCallback, useEffect, useState } from "react";

import { announceSignedOut, ask } from "~/bridge/api";
import { Connection, ConnectionOverrides, ConnectionState, serviceWords } from "~/lib/connection";
import { errorMessage } from "~/lib/errors";

/**
 * Where this browser connects, as Settings shows it and changes it. The background keeps the
 * overrides and applies them to every call; this holds the last state it reported and says what
 * each change did.
 */

export type SignInIds = Pick<Connection, "userPoolId" | "clientId">;

export interface ConnectionNotice {
  tone: "idle" | "ok" | "error";
  message: string;
}

export interface ConnectionPanel {
  /** What the background reported; null until it has answered. */
  state: ConnectionState | null;
  /** Counts the service changes made here, so readings taken from the old service are asked for again. */
  revision: number;
  /** What the last change did, or why it was refused. */
  notice: ConnectionNotice;
  saving: boolean;
  /** Use this service: a known one's address, or one written in. Resolves whether it was saved. */
  chooseService(url: string): Promise<boolean>;
  saveSignIn(ids: SignInIds): Promise<boolean>;
  /** The build's own pool and app client again. */
  resetSignIn(): Promise<boolean>;
  /** Every one of the build's values again. */
  resetAll(): Promise<boolean>;
}

const IDLE: ConnectionNotice = { tone: "idle", message: "" };

/** What the sign-in screen says when another pool ended the session. */
const SIGNED_OUT_REASON =
  "Sign-in now goes through a different user pool or app client. Sign in again with an account from that pool.";

const nowUsing = (state: ConnectionState): string => `Now using ${serviceWords(state.current.serviceUrl)}.`;

export const useConnection = (): ConnectionPanel => {
  const [state, setState] = useState<ConnectionState | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<ConnectionNotice>(IDLE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    ask({ type: "connection/read" })
      .then(setState)
      .catch((err: unknown) => setNotice({ tone: "error", message: errorMessage(err) }));
  }, []);

  const save = useCallback(async (patch: ConnectionOverrides, said: (next: ConnectionState) => string) => {
    setSaving(true);
    try {
      const result = await ask({ type: "connection/write", patch });
      setState(result.state);
      if (patch.serviceUrl !== undefined) setRevision((value) => value + 1);
      setNotice({ tone: "ok", message: said(result.state) });
      if (result.signedOut) announceSignedOut(SIGNED_OUT_REASON);
      return true;
    } catch (err) {
      setNotice({ tone: "error", message: errorMessage(err) });
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const chooseService = useCallback((url: string) => save({ serviceUrl: url }, nowUsing), [save]);
  const saveSignIn = useCallback((ids: SignInIds) => save(ids, () => "Sign-in saved."), [save]);
  const resetSignIn = useCallback(
    () => save({ userPoolId: "", clientId: "" }, () => "Sign-in is this build's own again."),
    [save],
  );
  const resetAll = useCallback(
    () => save({ serviceUrl: "", userPoolId: "", clientId: "" }, () => "Back to this build's own settings."),
    [save],
  );

  return { state, revision, notice, saving, chooseService, saveSignIn, resetSignIn, resetAll };
};
