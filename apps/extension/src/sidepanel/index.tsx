import { ReactNode } from "react";

import App from "~/ui/App";
import { customSignInOf } from "~/lib/connection";
import SignIn from "~/ui/SignIn";
import JobsList from "~/ui/screens/JobsList";
import { useTheme } from "~/ui/useTheme";
import { ServiceMarkProvider } from "~/ui/serviceMark";
import type { Screen } from "~/sidepanel/useJob";
import { PanelState, usePanel } from "~/sidepanel/usePanel";

import "~/ui/globals.built.css";
import { Button } from "~/ui/components/ui/button";
import { Letterhead } from "~/ui/components/Letterhead";
import { Panel } from "~/ui/components/Panel";
import { Fine, Lede, SectionFooter } from "~/ui/components/Section";
import { Skeleton } from "~/ui/components/ui/skeleton";

/**
 * The side panel: the assistant, whole.
 *
 * Five states, and each one is a real place rather than an empty version of the work order —
 * signing in, a tab with no site to work on, the job list, the job itself, and the moment
 * before we know which of those it is.
 */

/**
 * The panel while it is finding out what it is looking at.
 *
 * A skeleton of the real layout rather than a line of text, because the alternative is the
 * panel appearing to be empty and then jumping — and because opening the side panel on a slow
 * tab is the operator's first impression of the product. The shapes are the ones that will be
 * there: a job title, the goal line, the strip of view tabs, and the tag activity reading.
 *
 * `aria-busy` and one polite label; the bars themselves are decorative and hidden, because a
 * screen reader announcing six empty boxes is worse than silence.
 */
const Settling = (): ReactNode => (
  <div className="flex flex-col gap-3.5 pt-5" aria-busy="true" aria-live="polite" aria-label="Opening this job">
    <Skeleton className="h-[26px] w-[62%]" />
    <Skeleton className="h-[13px] w-[84%]" />
    <Skeleton className="h-[34px]" />
    <Skeleton className="h-[50px] shadow-press" />
    <Skeleton className="h-[52px] shadow-press" />
  </div>
);

const Frame = ({ children }: { children: ReactNode }): ReactNode => (
  <Panel plain>
    <Letterhead title="Integrations Assistant" />
    {children}
  </Panel>
);

const opening = (): ReactNode => (
  <Frame>
    <Settling />
  </Frame>
);

/** The job itself — or, for the moment before its session arrives, the panel still opening it. */
const job = (panel: PanelState): ReactNode =>
  panel.session ? (
    <App
      site={panel.site}
      session={panel.session}
      status={panel.status}
      activity={panel.activity}
      ledger={panel.ledger}
      identity={panel.identity}
      settings={panel.settings}
      handlers={panel.handlers}
      flow={panel.flow}
      generateBlocked={panel.generateBlocked}
      expanded={panel.expanded}
      onToggleSlip={panel.onToggleSlip}
      confirmingReset={panel.confirmingReset}
      access={panel.access}
      tagAccess={panel.tagAccess}
      pending={panel.pending}
      flowError={panel.flowError}
      settingsOpen={panel.settingsOpen}
      onOpenSettings={panel.onOpenSettings}
      onCloseSettings={panel.onCloseSettings}
      tagUrl={panel.tagUrl}
      simulation={panel.simulation}
      simulations={panel.simulations}
      onRemoveSimulation={panel.onRemoveSimulation}
      view={panel.view}
      onView={panel.onView}
      connection={panel.connection}
    />
  ) : (
    opening()
  );

/** Each of the five places the panel can be, drawn from what it knows. */
const SCREENS: Record<Screen, (panel: PanelState) => ReactNode> = {
  loading: opening,
  "sign-in": (panel) => (
    <Panel plain>
      <SignIn
        challenge={panel.challenge}
        busy={panel.authBusy}
        error={panel.authError}
        customSignIn={customSignInOf(panel.connection.state)}
        onUseBuildSignIn={() => void panel.connection.resetSignIn()}
        onSignIn={panel.signIn}
        onAnswer={panel.answerChallenge}
      />
    </Panel>
  ),
  "no-site": (panel) => (
    <Frame>
      <Lede>This tab is not on a website yet.</Lede>
      <Fine>
        Open the client’s site in this tab and the work order for it appears here. Recording, verifying and deploying
        all happen against the real page, so there is nothing useful to show until there is one.
      </Fine>
      <SectionFooter>
        <Button type="button" variant="outline" onClick={panel.handlers.onOpenJobs}>
          Your jobs
        </Button>
      </SectionFooter>
    </Frame>
  ),
  jobs: (panel) => (
    <JobsList
      jobs={panel.jobs}
      currentSite={panel.site}
      onOpen={panel.onOpenJob}
      onDelete={panel.onDeleteJob}
      onBack={panel.onBackToJob}
    />
  ),
  job,
};

export const SidePanel = (): ReactNode => {
  const panel = usePanel();
  useTheme(panel.settings.theme);
  return <ServiceMarkProvider state={panel.connection.state}>{SCREENS[panel.screen](panel)}</ServiceMarkProvider>;
};

export default SidePanel;
