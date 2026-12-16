import { useCallback, useState } from "react";

import { ask } from "~/bridge/api";
import { JobSummary } from "~/store/jobs";

import type { Screen } from "./useJob";

/**
 * Every job kept in this browser, and the moves between the list and a job.
 */

interface JobsListInputs {
  tabId(): number;
  loadJob(id: number): Promise<void>;
  setScreen(screen: Screen): void;
  closeSettings(): void;
}

export interface JobsList {
  jobs: JobSummary[];
  open(): Promise<void>;
  openJob(site: string): Promise<void>;
  deleteJob(site: string): Promise<void>;
  backToJob(): Promise<void>;
  clearAll(): Promise<void>;
}

export const useJobsList = ({ tabId, loadJob, setScreen, closeSettings }: JobsListInputs): JobsList => {
  const [jobs, setJobs] = useState<JobSummary[]>([]);

  const open = useCallback(async () => {
    setJobs(await ask({ type: "job/list" }));
    closeSettings();
    setScreen("jobs");
  }, [closeSettings, setScreen]);

  const openJob = useCallback(
    async (site: string) => {
      setScreen("loading");
      // Opening a job from the list means opening the site it belongs to: the recorder and
      // Verify both need that page in front of us, so the tab goes there and the panel follows.
      await chrome.tabs.update(tabId(), { url: `https://${site}/` });
      await loadJob(tabId());
    },
    [setScreen, tabId, loadJob],
  );

  const deleteJob = useCallback(async (site: string) => {
    await ask({ type: "job/delete", site });
    setJobs(await ask({ type: "job/list" }));
  }, []);

  const backToJob = useCallback(() => loadJob(tabId()), [loadJob, tabId]);

  const clearAll = useCallback(async () => {
    await ask({ type: "job/clear-all" });
    setJobs([]);
    await loadJob(tabId());
  }, [loadJob, tabId]);

  return { jobs, open, openJob, deleteJob, backToJob, clearAll };
};
