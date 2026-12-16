import { useCallback, useState } from "react";

import type { AuthChallenge, Identity } from "~/auth/cognito";
import { AuthState, ask } from "~/bridge/api";
import { errorMessage } from "~/lib/errors";

/**
 * Who is signed in, and the two ways to become so: a username and password, then whatever
 * challenge Cognito answers with. The background holds the session; this holds what the
 * sign-in screen shows of it.
 */

export interface Auth {
  identity: Identity | null;
  setIdentity(identity: Identity | null): void;
  challenge: AuthChallenge | null;
  busy: boolean;
  error: string;
  /** Forgets who was signed in, with the reason the sign-in screen gives. */
  forget(reason: string): void;
  signIn(username: string, password: string): void;
  answerChallenge(kind: AuthChallenge["kind"], answer: string): void;
}

interface AuthInputs {
  tabId(): number;
  /** Opens the bound tab's job, once an attempt ends with someone signed in. */
  loadJob(id: number): Promise<void>;
}

export const useAuth = ({ tabId, loadJob }: AuthInputs): Auth => {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = useCallback(
    async (request: () => Promise<AuthState>): Promise<void> => {
      setBusy(true);
      setError("");
      try {
        const state = await request();
        setChallenge(state.challenge);
        setIdentity(state.identity);
        if (state.identity) await loadJob(tabId());
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [loadJob, tabId],
  );

  const forget = useCallback((reason: string) => {
    setIdentity(null);
    setChallenge(null);
    setError(reason);
  }, []);

  return {
    identity,
    setIdentity,
    challenge,
    busy,
    error,
    forget,
    signIn: (username, password) => void attempt(() => ask({ type: "auth/sign-in", username, password })),
    answerChallenge: (kind, answer) => void attempt(() => ask({ type: "auth/answer", kind, answer })),
  };
};
