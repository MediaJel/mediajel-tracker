import { Dispatch, SetStateAction, useCallback, useState } from "react";

import { errorMessage } from "~/lib/errors";

/**
 * What the panel is doing right now, named.
 *
 * A boolean would be cheaper and useless: these actions take between 200ms and two minutes,
 * they are started from different places, and an operator watching a frozen button needs to
 * know which of them they are waiting for. `null` is the resting state.
 */
export type Pending =
  | "starting"
  | "stopping"
  | "generating"
  | "cancelling"
  | "verifying"
  | "checking-targets"
  | "deploying"
  | "resetting"
  | "loading-job";

export interface Flow {
  /** The action in flight, or null. Drives every in-progress affordance in the panel. */
  pending: Pending | null;
  setPending: Dispatch<SetStateAction<Pending | null>>;
  /** A failure from the flow itself (stop, advance, verify, generate) — never a deploy. */
  flowError: string;
  clearError(): void;
  /** What the last verify run reported going wrong. */
  verifyRunErrors: string[];
  setVerifyRunErrors(errors: string[]): void;
  run(name: Pending, work: () => Promise<unknown>): Promise<void>;
}

/** An action is over — unless another has started since, whose name keeps showing. */
export const settle = (current: Pending | null, name: Pending): Pending | null => (current === name ? null : current);

export const useFlow = (): Flow => {
  const [pending, setPending] = useState<Pending | null>(null);
  const [flowError, setFlowError] = useState("");
  const [verifyRunErrors, setVerifyRunErrors] = useState<string[]>([]);

  /**
   * Every action the panel starts goes through here, so that starting one is visible and
   * failing one lands somewhere an operator will look.
   *
   * It used to do neither: no busy state at all, and every failure — a snapshot, a step change,
   * a verify — was written into `deployError`, which meant a failed Stop surfaced as a deploy
   * error three steps before there was anything to deploy.
   */
  const run = useCallback(async (name: Pending, work: () => Promise<unknown>): Promise<void> => {
    setPending(name);
    setFlowError("");
    try {
      await work();
    } catch (err) {
      setFlowError(errorMessage(err));
    } finally {
      setPending((current) => settle(current, name));
    }
  }, []);

  const clearError = useCallback(() => setFlowError(""), []);

  return { pending, setPending, flowError, clearError, verifyRunErrors, setVerifyRunErrors, run };
};
