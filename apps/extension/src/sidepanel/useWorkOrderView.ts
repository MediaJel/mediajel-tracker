import { useCallback, useEffect, useState } from "react";

import { WidgetSession } from "@mediajel/assistant-core/types";

import { View } from "~/ui/views";

/**
 * The work order's own view state — kept here, never in the session: which view is showing,
 * which slips are open, whether the start-over bar is up, and the clock ticking while recording.
 */

export interface WorkOrderView {
  view: View;
  setView(view: View): void;
  expanded: string[];
  toggleSlip(number: string): void;
  closeSlips(): void;
  confirmingReset: boolean;
  setConfirmingReset(confirming: boolean): void;
}

/** Opens a closed slip, or closes an open one. */
const toggled = (open: string[], number: string): string[] =>
  open.includes(number) ? open.filter((entry) => entry !== number) : [...open, number];

/** The elapsed clock in the Record body: a render a second, only while recording. */
const useRecordingClock = (session: WidgetSession | null): void => {
  const recording = session?.step === "recording";
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);
};

export const useWorkOrderView = (site: string, session: WidgetSession | null): WorkOrderView => {
  const [view, setView] = useState<View>("overview");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [confirmingReset, setConfirmingReset] = useState(false);

  // A new site opens on its Overview: the view is a look at a page, not a preference.
  useEffect(() => setView("overview"), [site]);
  useRecordingClock(session);

  const toggleSlip = useCallback((number: string) => setExpanded((open) => toggled(open, number)), []);
  const closeSlips = useCallback(() => setExpanded([]), []);

  return { view, setView, expanded, toggleSlip, closeSlips, confirmingReset, setConfirmingReset };
};
