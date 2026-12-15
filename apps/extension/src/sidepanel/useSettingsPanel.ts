import { useCallback, useEffect, useState } from "react";

import { SiteSimulation } from "@mediajel/assistant-core/simulation";

import { ask } from "~/bridge/api";
import { errorMessage } from "~/lib/errors";
import { DEFAULT_SETTINGS, Settings } from "~/store/settings";

/**
 * Settings: what the operator chose, whether this account can reach the service, and every tag
 * simulated in this browser. Read when the panel binds and when the overlay opens.
 */

export interface Access {
  status: "idle" | "checking" | "ok" | "error";
  message: string;
}

export interface SettingsPanel {
  settings: Settings;
  setSettings(settings: Settings): void;
  open: boolean;
  setOpen(open: boolean): void;
  close(): void;
  access: Access;
  /** Every tag simulated in this browser. */
  simulations: SiteSimulation[];
  setSimulations(simulations: SiteSimulation[]): void;
  /** The tag URL the panel offers: the one last injected, or this build's. */
  tagUrl: string;
  checkAccess(): Promise<void>;
  patch(next: Partial<Settings>): Promise<void>;
}

const IDLE: Access = { status: "idle", message: "" };

const DEFAULT_TAG_URL = (process.env.PLASMO_PUBLIC_TAG_URL ?? "").trim();

export const useSettingsPanel = (): SettingsPanel => {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState<Access>(IDLE);
  const [simulations, setSimulations] = useState<SiteSimulation[]>([]);

  // Settings lists every simulated tag in this browser, read when it opens.
  useEffect(() => {
    if (!open) return;
    ask({ type: "simulation/list" })
      .then(setSimulations)
      .catch(() => setSimulations([]));
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  const checkAccess = useCallback(async () => {
    setAccess({ status: "checking", message: "" });
    try {
      const line = await ask({ type: "auth/check-access" });
      setAccess({ status: "ok", message: `Access confirmed — ${line}.` });
    } catch (err) {
      setAccess({ status: "error", message: errorMessage(err) });
    }
  }, []);

  /** A change of settings makes the last access check stale, so its answer goes. */
  const patch = useCallback(async (next: Partial<Settings>) => {
    setSettings(await ask({ type: "settings/write", patch: next }));
    setAccess((current) => (current.status === "idle" ? current : IDLE));
  }, []);

  return {
    settings,
    setSettings,
    open,
    setOpen,
    close,
    access,
    simulations,
    setSimulations,
    tagUrl: settings.lastInjectedTagUrl || DEFAULT_TAG_URL,
    checkAccess,
    patch,
  };
};
