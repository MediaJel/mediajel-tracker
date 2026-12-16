import { Dispatch, SetStateAction, useCallback, useMemo, useState } from "react";

import { replacementBlockers } from "@mediajel/assistant-core/deploy/replace";
import { deployTargets } from "@mediajel/assistant-core/deploy/targets";
import { AssistantReadiness, deployBlockedBecause } from "@mediajel/assistant-core/state/machine";
import { WidgetSession } from "@mediajel/assistant-core/types";

import { ask } from "~/bridge/api";
import { errorMessage } from "~/lib/errors";
import type { ExistingTag } from "~/service/client";
import { AppFlowState } from "~/ui/contract";
import { TargetState, keptFile } from "~/ui/screens/DeploySection";

import { Pending, settle } from "./useFlow";

/**
 * The Deploy step: which file the tag goes to, what that file holds now, and the commit.
 */

type DeployState = AppFlowState["deploy"];
type Targets = DeployState["targets"];
type Kind = DeployState["selected"];

/** Both candidate files before anything is known of them — or while they are being read. */
const unread = (targets: ReturnType<typeof deployTargets>, existing: null | "checking"): Targets => ({
  domain: { info: targets.domain, existing },
  appId: targets.appId ? { info: targets.appId, existing } : null,
});

/** The file as read: its start for the panel, its sha for the commit, and — from the whole of it — whether it may be replaced. */
const existingOf = (file: ExistingTag): TargetState["existing"] => {
  if (!file.exists) return "new";
  const content = file.content ?? "";
  return { preview: content.slice(0, 400), sha: file.sha ?? "", blockers: replacementBlockers(content) };
};

/** Reads one candidate file from the repo so the choice shows new-vs-update honestly. */
const look = async (state: TargetState, unavailable: (reason: string) => void): Promise<TargetState> => {
  try {
    const file = await ask({ type: "service/existing-tag", kind: state.info.kind, name: state.info.name });
    return { ...state, existing: existingOf(file) };
  } catch (err) {
    // One failure here is not like the others. "We could not read the repo" is a shrug;
    // "this service holds no deploy credential" means the Deploy step cannot work at all,
    // and swallowing it let an operator record, generate, verify and approve a tag before
    // a 500 at the commit told them. Keep the honest null either way, but say the second.
    const reason = errorMessage(err);
    if (/deploy credential/i.test(reason)) unavailable(reason);
    return { ...state, existing: null };
  }
};

/** The target the operator chose: the app-id file only when there is one. */
const chosen = (selected: Kind, targets: Targets | null): TargetState | undefined => {
  if (!targets) return undefined;
  return selected === "app-id" && targets.appId ? targets.appId : targets.domain;
};

/** The sha of the file the operator was shown, so a commit over a file changed since is refused. */
const shaOf = ({ existing }: TargetState): string | undefined =>
  existing && typeof existing === "object" ? existing.sha : undefined;

const suggestion = (session: WidgetSession | null): Kind | undefined => session?.generation?.suggestedTarget.kind;

/** The model's suggestion — the app-id file only when the page names an app ID. */
const suggestedKind = (suggested: Kind | undefined, appId: string): Kind =>
  suggested === "app-id" && appId ? "app-id" : "domain";

const cdnStateOf = (session: WidgetSession | null): DeployState["cdnState"] =>
  session?.deploy?.cdnUrl ? "waiting" : "idle";

interface DeployInputs {
  tabId(): number;
  setPending: Dispatch<SetStateAction<Pending | null>>;
  session: WidgetSession | null;
  site: string;
  appId: string;
  /** Who is asking and whether the tag is theirs: what the machine weighs before any deploy. */
  ready: AssistantReadiness;
}

export interface Deploy {
  state: DeployState;
  /** Into the Deploy step: the suggested file selected, and both candidates read. */
  prepare(): Promise<void>;
  select(kind: Kind): void;
  deploy(): Promise<void>;
  /** Forgets the files read and any deploy failure, for the next job. */
  clear(): void;
  clearError(): void;
}

export const useDeploy = ({ tabId, setPending, session, site, appId, ready }: DeployInputs): Deploy => {
  const [targets, setTargets] = useState<Targets | null>(null);
  const [selected, setSelected] = useState<Kind>("domain");
  const [deploying, setDeploying] = useState(false);
  const [deployError, setDeployError] = useState("");
  /** Why this service could not deploy even if the operator is signed in. Empty when it can. */
  const [unavailable, setUnavailable] = useState("");

  const fallback = useMemo(() => unread(deployTargets(site, appId), null), [site, appId]);

  const checkTargets = useCallback(async (forAppId: string, hostname: string) => {
    const initial = unread(deployTargets(hostname, forAppId), "checking");
    setTargets(initial);
    setUnavailable("");
    const domain = await look(initial.domain, setUnavailable);
    const app = initial.appId ? await look(initial.appId, setUnavailable) : null;
    setTargets({ domain, appId: app });
  }, []);

  const prepare = useCallback(async () => {
    setSelected(suggestedKind(suggestion(session), appId));
    await checkTargets(appId, site);
  }, [session, appId, site, checkTargets]);

  const deploy = useCallback(async () => {
    const current = chosen(selected, targets);
    if (!current || keptFile(current)) return;
    setDeploying(true);
    setPending("deploying");
    setDeployError("");
    try {
      await ask({
        type: "service/deploy",
        tabId: tabId(),
        kind: current.info.kind,
        name: current.info.name,
        appId,
        expectedSha: shaOf(current),
      });
    } catch (err) {
      setDeployError(errorMessage(err));
    } finally {
      setDeploying(false);
      setPending((value) => settle(value, "deploying"));
    }
  }, [selected, targets, tabId, appId, setPending]);

  const clear = useCallback(() => {
    setTargets(null);
    setDeployError("");
  }, []);

  const clearError = useCallback(() => setDeployError(""), []);

  return {
    state: {
      targets: targets ?? fallback,
      selected,
      deploying,
      deployError,
      deployBlocked: deployBlockedBecause(ready, unavailable),
      cdnState: cdnStateOf(session),
    },
    prepare,
    select: setSelected,
    deploy,
    clear,
    clearError,
  };
};
