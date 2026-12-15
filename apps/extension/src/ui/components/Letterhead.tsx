import { ReactNode } from "react";

import type { ServiceMark } from "~/lib/connection";
import { Mark } from "~/ui/icons";
import Stamp from "~/ui/components/Stamp";
import { useServiceMark } from "~/ui/serviceMark";

/**
 * The letterhead: the mark, MEDIAJEL, a hairline, and what this sheet is — WORK ORDER, YOUR JOBS,
 * INTEGRATIONS ASSISTANT. Every surface opens with it, so it is written once; the work order
 * hangs its two controls off the right end.
 *
 * While this browser talks to a service other than production, the sheet carries a stamp that
 * says which (STAGING, LOCAL, CUSTOM), in partner ink and still, because it was on the sheet
 * before anything happened and stays as long as the setting does.
 */

const LetterheadRow = ({
  title,
  stamp,
  children,
}: {
  title: string;
  stamp?: ReactNode;
  children?: ReactNode;
}): ReactNode => (
  <div className="flex items-center gap-[9px]">
    <Mark className="block size-[18px] flex-none [filter:var(--mj-mark-filter)]" />
    <span className="font-display text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
      MediaJel
    </span>
    <span className="h-[11px] w-px flex-none bg-border" aria-hidden="true" />
    <span className="font-display text-xs tracking-caps text-ink-faint uppercase">{title}</span>
    {stamp}
    {children ? <div className="ml-auto flex items-center gap-0.5">{children}</div> : null}
  </div>
);

const ServiceStamp = ({ mark }: { mark: ServiceMark }): ReactNode => (
  <span data-slot="service-mark" className="flex flex-none">
    <Stamp label={mark.label} tone="partner" still description={mark.description} />
  </span>
);

export const Letterhead = ({ title, children }: { title: string; children?: ReactNode }): ReactNode => {
  const mark = useServiceMark();
  if (!mark) return <LetterheadRow title={title}>{children}</LetterheadRow>;
  const stamp = <ServiceStamp mark={mark} />;
  // The work order's titles are short, so the stamp fits in line before its controls. The sign-in
  // sheet and the popup carry the long title in less room: the stamp goes under the letterhead
  // there, so the title is never folded to make room for it.
  return children ? (
    <LetterheadRow title={title} stamp={stamp}>
      {children}
    </LetterheadRow>
  ) : (
    <div className="flex flex-col gap-2">
      <LetterheadRow title={title} />
      {stamp}
    </div>
  );
};
