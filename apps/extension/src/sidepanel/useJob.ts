import { MutableRefObject, useCallback, useRef, useState } from "react";

import { TagRecord, TrackerStatus } from "@mediajel/assistant-core/tags";
import { WidgetSession } from "@mediajel/assistant-core/types";

import { JobPatch, JobView, Push, ask } from "~/bridge/api";
import { normalizeView } from "~/sidepanel/view";

/**
 * The job on screen and the tab it belongs to.
 *
 * The panel owns none of it: the site, its session and the tags on its page are read from the
 * background on every bind and reconnect, and only kept here to render.
 */

export type Screen = "loading" | "sign-in" | "no-site" | "jobs" | "job";

type TagsPush = Extract<Push, { type: "tags" }>;

export interface Job {
  screen: Screen;
  setScreen(screen: Screen): void;
  site: string;
  session: WidgetSession | null;
  setSession(session: WidgetSession | null): void;
  status: TrackerStatus;
  /** Every MediaJel tag known on the bound tab's page, in the order first seen. */
  tags: TagRecord[];
  /** Whether the page has had its moment to load a tag — "no tag" means nothing before this. */
  settled: boolean;
  /** Bumped on every reconnect and job load: the cue for what the panel reads to read it again. */
  generation: number;
  bumpGeneration(): void;
  tabIdRef: MutableRefObject<number | null>;
  /** The bound tab; throws while there is none. */
  tabId(): number;
  loadJob(id: number): Promise<void>;
  /** A data-only edit to the job on screen. */
  patch(op: JobPatch): void;
  /** What the background learned about the page's tags — unless it is about a site since left. */
  applyTags(push: TagsPush): void;
}

const EMPTY_STATUS: TrackerStatus = {
  appId: "",
  environment: "",
  version: "",
  event: "",
  collector: "",
  tagPresent: false,
  tags: [],
  trackTransPresent: false,
  optedOut: false,
  warnings: [],
};

export const useJob = (): Job => {
  const [screen, setScreen] = useState<Screen>("loading");
  const [site, setSite] = useState("");
  const [session, setSession] = useState<WidgetSession | null>(null);
  const [status, setStatus] = useState<TrackerStatus>(EMPTY_STATUS);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [settled, setSettled] = useState(false);
  const [generation, setGeneration] = useState(0);
  const siteRef = useRef("");
  const tabIdRef = useRef<number | null>(null);

  const bumpGeneration = useCallback(() => setGeneration((value) => value + 1), []);

  const tabId = useCallback((): number => {
    const id = tabIdRef.current;
    if (id === null) throw new Error("The assistant is not bound to a tab yet.");
    return id;
  }, []);

  const loadJob = useCallback(
    async (id: number) => {
      const answer = (await ask({ type: "job/open", tabId: id })) as JobView | null;
      if (!answer) {
        setScreen("no-site");
        return;
      }
      // An older service worker — the extension rebuilt on disk but not yet reloaded — answers in
      // its own shape; the page reads as one nothing is known about yet rather than as a crash.
      const view = normalizeView(answer);
      siteRef.current = view.site;
      setStatus(view.status);
      setTags(view.tags);
      setSettled(view.settled);
      setSite(view.site);
      setSession(view.session);
      setScreen("job");
      bumpGeneration();
    },
    [bumpGeneration],
  );

  const patch = useCallback((op: JobPatch) => void ask({ type: "job/patch", tabId: tabId(), patch: op }), [tabId]);

  const applyTags = useCallback((push: TagsPush) => {
    if (push.site !== siteRef.current) return;
    setTags(push.tags);
    setSettled(push.settled);
    setStatus(push.status);
  }, []);

  return {
    screen,
    setScreen,
    site,
    session,
    setSession,
    status,
    tags,
    settled,
    generation,
    bumpGeneration,
    tabIdRef,
    tabId,
    loadJob,
    patch,
    applyTags,
  };
};
