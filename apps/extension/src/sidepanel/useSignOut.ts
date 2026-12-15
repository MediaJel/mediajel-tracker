import { useCallback, useEffect } from "react";

import { WidgetSession } from "@mediajel/assistant-core/types";

import type { Identity } from "~/auth/cognito";
import { ask, onSignedOut } from "~/bridge/api";

import type { Screen } from "./useJob";

/**
 * The two ways a session ends: the operator signs out, or the background finds it over.
 */

interface Leaving {
  /** Forgets who was signed in, with the reason the sign-in screen gives. */
  forget(reason: string): void;
  setIdentity(identity: Identity | null): void;
  setSession(session: WidgetSession | null): void;
  setScreen(screen: Screen): void;
  clearFlowError(): void;
  clearDeployError(): void;
}

export interface SignOut {
  /** The session is over, for the reason given. */
  signedOut(reason: string): void;
  signOut(): Promise<void>;
}

export const useSignOut = ({
  forget,
  setIdentity,
  setSession,
  setScreen,
  clearFlowError,
  clearDeployError,
}: Leaving): SignOut => {
  /**
   * The session is over — found out by any request, or pushed by the background mid-generation. The
   * operator goes to sign in with the reason, instead of staying on a job whose every call now fails.
   */
  const signedOut = useCallback(
    (reason: string) => {
      forget(reason);
      setSession(null);
      clearFlowError();
      clearDeployError();
      setScreen("sign-in");
    },
    [forget, setSession, clearFlowError, clearDeployError, setScreen],
  );

  useEffect(() => onSignedOut(signedOut), [signedOut]);

  const signOut = useCallback(async () => {
    await ask({ type: "auth/sign-out" });
    setIdentity(null);
    setSession(null);
    setScreen("sign-in");
  }, [setIdentity, setSession, setScreen]);

  return { signedOut, signOut };
};
