import { useCallback, useMemo, useState } from "react";

import type { Job } from "./useJob";
import { receiverFor, usePushChannel } from "./usePushChannel";
import { SimulationPush, SimulationState, useSimulation } from "./useSimulation";
import { TagActivityState, useTagActivity } from "./useTagActivity";
import { EventsPush, WireEventsState, useWireEvents } from "./useWireEvents";

/**
 * What the panel hears about the page while a job is on screen — the background's pushes — and
 * the three readings built from them: the tags' activity, the wire ledger and the simulated tag.
 */

interface FeedInputs {
  job: Pick<
    Job,
    | "tabIdRef"
    | "screen"
    | "site"
    | "tags"
    | "settled"
    | "generation"
    | "setSession"
    | "applyTags"
    | "loadJob"
    | "bumpGeneration"
  >;
  setVerifyRunErrors(errors: string[]): void;
  clearDeployError(): void;
  signedOut(reason: string): void;
  /** Moves when Settings switches the service, so the activity is read from the new one. */
  revision: number;
}

export interface PageFeed {
  /** The last 7 days of every MediaJel tag on the page. */
  activity: TagActivityState;
  /** What the page's tags have sent from this tab, newest first. */
  ledger: WireEventsState;
  /** The tag simulated on this site, if any, and what the page did with it. */
  simulation: SimulationState;
}

export const usePageFeed = ({
  job,
  setVerifyRunErrors,
  clearDeployError,
  signedOut,
  revision,
}: FeedInputs): PageFeed => {
  const { tabIdRef, screen, site, tags, settled, generation, setSession, applyTags, loadJob, bumpGeneration } = job;
  /** The latest ledger push, and how many times the ledger has had to be read again. */
  const [ledgerDelta, setLedgerDelta] = useState<EventsPush | null>(null);
  const [simulationPush, setSimulationPush] = useState<SimulationPush | null>(null);

  const receive = useMemo(
    () =>
      receiverFor({
        session: (push) => setSession(push.session),
        "verify-result": (push) => setVerifyRunErrors(push.errors),
        "generation-error": () => clearDeployError(),
        "signed-out": (push) => signedOut(push.message),
        tags: applyTags,
        events: (push) => setLedgerDelta(push),
        simulation: (push) => setSimulationPush(push),
      }),
    [setSession, setVerifyRunErrors, clearDeployError, signedOut, applyTags],
  );
  const reconnected = useCallback(
    (id: number) => {
      void loadJob(id);
      bumpGeneration();
    },
    [loadJob, bumpGeneration],
  );

  const active = screen === "job";
  usePushChannel({ tabIdRef, active, site, receive, onReconnect: reconnected });

  const activity = useTagActivity({ active, tags, settled, revision });
  const ledger = useWireEvents({ active, tabId: tabIdRef.current, site, delta: ledgerDelta, generation });
  const simulation = useSimulation({
    active,
    tabId: tabIdRef.current,
    site,
    push: simulationPush,
    generation,
    tags,
    settled,
  });

  return { activity, ledger, simulation };
};
