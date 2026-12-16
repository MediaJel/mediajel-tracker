import { AssistantReadiness, canGenerate } from "@mediajel/assistant-core/state/machine";
import { TrackerStatus } from "@mediajel/assistant-core/tags";
import { WidgetSession } from "@mediajel/assistant-core/types";
import { SiteSimulation } from "@mediajel/assistant-core/simulation";

import type { AuthChallenge, Identity } from "~/auth/cognito";
import { serviceUrlIn } from "~/lib/connection";
import { JobSummary } from "~/store/jobs";
import { Settings } from "~/store/settings";
import { AppFlowState, AppHandlers, TagAccessState } from "~/ui/contract";
import { View } from "~/ui/views";

import { useAuth } from "./useAuth";
import { ConnectionPanel, useConnection } from "./useConnection";
import { useDeploy } from "./useDeploy";
import { Pending, useFlow } from "./useFlow";
import { useHandlers } from "./useHandlers";
import { Screen, useJob } from "./useJob";
import { useJobsList } from "./useJobsList";
import { usePageFeed } from "./usePageFeed";
import { Access, useSettingsPanel } from "./useSettingsPanel";
import { useSignOut } from "./useSignOut";
import type { SimulationState } from "./useSimulation";
import { useTabBinding } from "./useTabBinding";
import { useTagAccess } from "./useTagAccess";
import type { TagActivityState } from "./useTagActivity";
import type { WireEventsState } from "./useWireEvents";
import { useWorkOrderView } from "./useWorkOrderView";

/**
 * Everything the panel knows and every move it can make.
 *
 * This is `widget.ts` rebuilt for a world where the state lives somewhere else. The old
 * version owned the session, the recorder and the network; this owns none of them — it asks
 * the background and re-renders when the background says something changed. What is left here
 * is genuinely view state: which slip is open, which deploy target is selected, whether the
 * start-over bar is showing. Each concern is its own hook beside this one; this joins them.
 *
 * The one rule worth stating: nothing in the panel writes `session.step`. Every step change
 * goes through the background, which runs the machine, which is the only thing that can say no.
 */

export interface PanelState {
  screen: Screen;
  /** The action in flight, or null. Drives every in-progress affordance in the panel. */
  pending: Pending | null;
  /** A failure from the flow itself (stop, advance, verify, generate) — never a deploy. */
  flowError: string;
  identity: Identity | null;
  challenge: AuthChallenge | null;
  authBusy: boolean;
  authError: string;
  settings: Settings;
  site: string;
  session: WidgetSession | null;
  status: TrackerStatus;
  /** The last 7 days of every MediaJel tag on the page. */
  activity: TagActivityState;
  /** What the page's tags have sent from this tab, newest first. */
  ledger: WireEventsState;
  /** The tag simulated on this site, if any, and what the page did with it. */
  simulation: SimulationState;
  /** Every tag simulated in this browser, for Settings. */
  simulations: SiteSimulation[];
  onRemoveSimulation(site: string): void;
  jobs: JobSummary[];
  flow: AppFlowState;
  generateBlocked: string;
  expanded: string[];
  confirmingReset: boolean;
  settingsOpen: boolean;
  access: Access;
  /** Whether this account may deploy the page's tag, and why not when it may not. */
  tagAccess: TagAccessState;
  tagUrl: string;
  /** Which of the work order's views is showing. */
  view: View;
  onView(view: View): void;
  handlers: AppHandlers;
  onToggleSlip(number: string): void;
  onOpenSettings(): void;
  onCloseSettings(): void;
  onOpenJob(site: string): void;
  onDeleteJob(site: string): void;
  onBackToJob(): void;
  signIn(username: string, password: string): void;
  answerChallenge(kind: AuthChallenge["kind"], answer: string): void;
  /** Where this browser connects: the service it calls and the pool it signs in with. */
  connection: ConnectionPanel;
}

/** What Generate and Deploy weigh: who is signed in, what they acknowledged, whose tag this is. */
const readiness = (identity: Identity | null, settings: Settings, tagAccess: TagAccessState): AssistantReadiness => ({
  signedIn: !!identity,
  acknowledgedDataSharing: settings.acknowledgedDataSharing,
  tagRefusal: tagAccess.status === "refused" ? tagAccess.reason : "",
});

const generateBlockedBecause = (ready: AssistantReadiness, serviceUrl: string): string => {
  if (!serviceUrl)
    return "There is no assistant service to generate with. Choose one in Settings, under Service connection.";
  if (!ready.signedIn) return "Sign in with your MediaJel account.";
  if (!canGenerate(ready)) return "Tick the data-sharing acknowledgement in Settings.";
  return "";
};

export const usePanel = (): PanelState => {
  const job = useJob();
  const { setScreen, setSession, tabId, loadJob } = job;
  const settingsPanel = useSettingsPanel();
  const connection = useConnection();
  const auth = useAuth({ tabId, loadJob });
  const flow = useFlow();
  const tagAccess = useTagAccess(auth.identity, job.status.appId, connection.revision);
  const ready = readiness(auth.identity, settingsPanel.settings, tagAccess);
  const deploy = useDeploy({
    tabId,
    setPending: flow.setPending,
    session: job.session,
    site: job.site,
    appId: job.status.appId,
    ready,
  });
  const workOrder = useWorkOrderView(job.site, job.session);
  const { signedOut, signOut } = useSignOut({
    forget: auth.forget,
    setIdentity: auth.setIdentity,
    setSession,
    setScreen,
    clearFlowError: flow.clearError,
    clearDeployError: deploy.clearError,
  });

  useTabBinding({
    tabIdRef: job.tabIdRef,
    setSettings: settingsPanel.setSettings,
    setIdentity: auth.setIdentity,
    setScreen,
    loadJob,
  });
  const feed = usePageFeed({
    job,
    setVerifyRunErrors: flow.setVerifyRunErrors,
    clearDeployError: deploy.clearError,
    signedOut,
    revision: connection.revision,
  });
  const jobsList = useJobsList({ tabId, loadJob, setScreen, closeSettings: settingsPanel.close });

  const handlers = useHandlers({
    tabId,
    run: flow.run,
    patch: job.patch,
    session: job.session,
    setVerifyRunErrors: flow.setVerifyRunErrors,
    clearDeploy: deploy.clear,
    closeSlips: workOrder.closeSlips,
    setConfirmingReset: workOrder.setConfirmingReset,
    prepareDeploy: deploy.prepare,
    selectTarget: deploy.select,
    deploy: deploy.deploy,
    checkAccess: settingsPanel.checkAccess,
    patchSettings: settingsPanel.patch,
    openJobs: jobsList.open,
    clearAllJobs: jobsList.clearAll,
    signOut,
  });

  return {
    screen: job.screen,
    pending: flow.pending,
    flowError: flow.flowError,
    tagAccess,
    identity: auth.identity,
    challenge: auth.challenge,
    authBusy: auth.busy,
    authError: auth.error,
    settings: settingsPanel.settings,
    site: job.site,
    session: job.session,
    status: job.status,
    activity: feed.activity,
    ledger: feed.ledger,
    simulation: feed.simulation,
    simulations: settingsPanel.simulations,
    onRemoveSimulation: (target) => void feed.simulation.remove(target).then(settingsPanel.setSimulations),
    jobs: jobsList.jobs,
    flow: { verifyRunErrors: flow.verifyRunErrors, deploy: deploy.state },
    generateBlocked: generateBlockedBecause(ready, serviceUrlIn(connection.state)),
    expanded: workOrder.expanded,
    confirmingReset: workOrder.confirmingReset,
    settingsOpen: settingsPanel.open,
    access: settingsPanel.access,
    tagUrl: settingsPanel.tagUrl,
    view: workOrder.view,
    onView: workOrder.setView,
    handlers,
    onToggleSlip: workOrder.toggleSlip,
    onOpenSettings: () => settingsPanel.setOpen(true),
    onCloseSettings: settingsPanel.close,
    onOpenJob: (next) => void jobsList.openJob(next),
    onDeleteJob: (next) => void jobsList.deleteJob(next),
    onBackToJob: () => void jobsList.backToJob(),
    signIn: auth.signIn,
    answerChallenge: auth.answerChallenge,
    connection,
  };
};
