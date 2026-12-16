import { useMemo } from "react";

import { WidgetSession } from "@mediajel/assistant-core/types";

import { JobPatch, ask } from "~/bridge/api";
import { AppHandlers } from "~/ui/contract";
import { Settings } from "~/store/settings";

import type { Pending } from "./useFlow";

/**
 * Every move a screen can ask the panel to make.
 *
 * Nothing here writes `session.step`. A move that changes the job asks the background, which
 * runs the machine — the only thing that can say no — and goes through `run`, so it shows while
 * it works and says why when it fails.
 */

interface Moves {
  tabId(): number;
  run(name: Pending, work: () => Promise<unknown>): Promise<void>;
  patch(op: JobPatch): void;
  session: WidgetSession | null;
  setVerifyRunErrors(errors: string[]): void;
  /** Forgets the files read for a deploy and its failure. */
  clearDeploy(): void;
  closeSlips(): void;
  setConfirmingReset(confirming: boolean): void;
  /** Into the Deploy step: the suggested file selected, and both candidates read. */
  prepareDeploy(): Promise<void>;
  selectTarget(kind: "domain" | "app-id"): void;
  deploy(): Promise<void>;
  checkAccess(): Promise<void>;
  patchSettings(next: Partial<Settings>): Promise<void>;
  openJobs(): Promise<void>;
  clearAllJobs(): Promise<void>;
  signOut(): Promise<void>;
}

const recordingMoves = ({ tabId, run, patch, session }: Moves) =>
  ({
    onStartRecording: (goal) => void run("starting", () => ask({ type: "page/start-recording", tabId: tabId(), goal })),
    onStopRecording: () => void run("stopping", () => ask({ type: "page/stop-recording", tabId: tabId() })),
    onDiscard: () => void run("resetting", () => ask({ type: "job/reset", tabId: tabId() })),
    onToggleMark: (id) => patch({ op: "toggle-mark", id }),
    onNotes: (notes) => patch({ op: "notes", notes }),
    onBackToRecording: () =>
      void run("starting", async () => {
        await ask({ type: "job/advance", tabId: tabId(), to: "recording" });
        await ask({ type: "page/start-recording", tabId: tabId(), goal: session?.goal ?? "transaction" });
      }),
  }) satisfies Partial<AppHandlers>;

const generationMoves = ({ tabId, run, patch }: Moves) => {
  const generate = (): void => void run("generating", () => ask({ type: "service/generate", tabId: tabId() }));
  return {
    onGenerate: generate,
    onCancelGenerate: () => void run("cancelling", () => ask({ type: "service/cancel-generate", tabId: tabId() })),
    onRegenerate: generate,
    onCodeEdit: (code) => patch({ op: "code", code }),
    onRechoose: () =>
      void run("resetting", async () => {
        await ask({ type: "job/advance", tabId: tabId(), to: "review" });
        patch({ op: "clear-marks" });
      }),
    onEvidenceMode: (mode) => patch({ op: "evidence-mode", mode }),
  } satisfies Partial<AppHandlers>;
};

const verifyMoves = ({ tabId, run, setVerifyRunErrors, prepareDeploy }: Moves) =>
  ({
    onVerify: () =>
      void run("verifying", async () => {
        await ask({ type: "job/advance", tabId: tabId(), to: "verify" });
        setVerifyRunErrors([]);
        await ask({ type: "page/verify", tabId: tabId() });
      }),
    onVerifyRunAgain: () => void run("verifying", () => ask({ type: "page/verify", tabId: tabId() })),
    onBackToCode: () => void run("loading-job", () => ask({ type: "job/advance", tabId: tabId(), to: "result" })),
    onApproveVerify: () =>
      void run("checking-targets", async () => {
        await ask({ type: "job/advance", tabId: tabId(), to: "deploy" });
        await prepareDeploy();
      }),
  }) satisfies Partial<AppHandlers>;

const deployMoves = (moves: Moves) => {
  const { tabId, run, session, setConfirmingReset, selectTarget, deploy } = moves;
  /** What a job leaves behind: the files read for its deploy and its failure, verify errors, open slips. */
  const clearWork = (): void => {
    moves.clearDeploy();
    moves.setVerifyRunErrors([]);
    moves.closeSlips();
  };
  return {
    onSelectTarget: (kind) => selectTarget(kind),
    onDeploy: () => void deploy(),
    onStartAnother: () =>
      void run("resetting", async () => {
        clearWork();
        await ask({ type: "job/reset", tabId: tabId() });
      }),
    onRequestReset: () => setConfirmingReset(true),
    onCancelReset: () => setConfirmingReset(false),
    onConfirmReset: () =>
      void run("resetting", async () => {
        setConfirmingReset(false);
        clearWork();
        await ask({ type: "job/reset", tabId: tabId(), goal: session?.goal });
      }),
  } satisfies Partial<AppHandlers>;
};

const accountMoves = ({ tabId, run, checkAccess, patchSettings, openJobs, clearAllJobs, signOut }: Moves) =>
  ({
    onCheckAccess: () => void checkAccess(),
    onSettingsPatch: (next) => void patchSettings(next),
    onSignOut: () => void signOut(),
    onClearDedup: () => void run("loading-job", () => ask({ type: "page/clear-dedup", tabId: tabId() })),
    onClearAllJobs: () => void clearAllJobs(),
    onOpenJobs: () => void openJobs(),
  }) satisfies Partial<AppHandlers>;

export const useHandlers = (moves: Moves): AppHandlers => {
  const { tabId, run, patch, session, setVerifyRunErrors, clearDeploy, closeSlips, setConfirmingReset } = moves;
  const { prepareDeploy, selectTarget, deploy, checkAccess, patchSettings, openJobs, clearAllJobs, signOut } = moves;
  return useMemo(() => {
    const current: Moves = {
      tabId,
      run,
      patch,
      session,
      setVerifyRunErrors,
      clearDeploy,
      closeSlips,
      setConfirmingReset,
      prepareDeploy,
      selectTarget,
      deploy,
      checkAccess,
      patchSettings,
      openJobs,
      clearAllJobs,
      signOut,
    };
    return {
      ...recordingMoves(current),
      ...generationMoves(current),
      ...verifyMoves(current),
      ...deployMoves(current),
      ...accountMoves(current),
    };
  }, [
    tabId,
    run,
    patch,
    session,
    setVerifyRunErrors,
    clearDeploy,
    closeSlips,
    setConfirmingReset,
    prepareDeploy,
    selectTarget,
    deploy,
    checkAccess,
    patchSettings,
    openJobs,
    clearAllJobs,
    signOut,
  ]);
};
