import { FormEvent, ReactNode, useEffect, useId, useState } from "react";

import {
  ConnectionState,
  SERVICES,
  anyOverride,
  hostOf,
  regionOf,
  serviceLabel,
  serviceNameOf,
  serviceUrlProblem,
  serviceWords,
  signInDraft,
  signInOverridden,
} from "~/lib/connection";
import type { ConnectionNotice, ConnectionPanel, SignInIds } from "~/sidepanel/useConnection";
import { Chevron } from "~/ui/components/Chevron";
import { Eyebrow, Fine } from "~/ui/components/Section";
import { Button } from "~/ui/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "~/ui/components/ui/collapsible";
import { Field, FieldLabel, FieldLegend, FieldSet } from "~/ui/components/ui/field";
import { Input } from "~/ui/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "~/ui/components/ui/toggle-group";

/**
 * Service connection: which assistant service this browser calls, and which user pool it signs in
 * with. Folded at the foot of Settings because almost nobody changes it, and its row says what is
 * in use, so nobody has to open it to find out.
 *
 * The service is one press: the three places the module runs, or an address written in. Sign-in
 * waits one fold further down, because changing it ends the session. Everything here is per
 * browser, and the build's own values are always one press away.
 */

interface Props {
  state: ConnectionState;
  connection: ConnectionPanel;
}

const NO_PROBLEMS = { userPoolId: "", clientId: "" };

/** Under a field: what to write in it, or, once it was left or sent, why what is written is refused. */
const FieldNote = ({ id, problem, help }: { id: string; problem: string; help: string }): ReactNode =>
  problem ? (
    <p id={id} role="alert" className="m-0 text-xs text-warning-text">
      {problem}
    </p>
  ) : (
    <Fine id={id} className="mb-0">
      {help}
    </Fine>
  );

interface MachineFieldProps {
  label: string;
  value: string;
  /** Why the value is refused; "" until the field has been left or sent. */
  problem: string;
  help: string;
  inputMode?: "url" | "text";
  onChange(value: string): void;
  onLeave(): void;
}

/** A field for a machine's value (an address, an ID): mono, no spellcheck, its note under it. */
const MachineField = ({ label, value, problem, help, inputMode, onChange, onLeave }: MachineFieldProps): ReactNode => {
  const id = useId();
  const noteId = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        className="font-mono"
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={noteId}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={onLeave}
      />
      <FieldNote id={noteId} problem={problem} help={help} />
    </Field>
  );
};

/** What the last change did, in platform ink, or why it was refused, in warning ink. */
const Notice = ({ notice }: { notice: ConnectionNotice }): ReactNode => {
  if (notice.tone === "idle") return null;
  return notice.tone === "ok" ? (
    <p role="status" className="mt-2 mb-0 text-sm text-platform-text">
      {notice.message}
    </p>
  ) : (
    <p role="alert" className="mt-2 mb-0 text-sm text-warning-text">
      {notice.message}
    </p>
  );
};

/** The address a known service is called at, printed so nobody has to trust a name. */
const Address = ({ url }: { url: string }): ReactNode => (
  <p data-slot="service-address" className="mt-2 mb-0 font-mono text-xs wrap-anywhere text-muted-foreground">
    {url || "This build has no service address."}
  </p>
);

/** Where an address written in starts: the custom one in use, or nothing. */
const startingAddress = (state: ConnectionState): string =>
  serviceNameOf(state.current.serviceUrl) === "custom" ? state.current.serviceUrl : "";

const CustomAddress = ({ state, connection }: Props): ReactNode => {
  const [value, setValue] = useState(() => startingAddress(state));
  const [judged, setJudged] = useState(false);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setJudged(true);
    if (!serviceUrlProblem(value) && !connection.saving) void connection.chooseService(value);
  };
  return (
    <form noValidate data-slot="custom-service" className="mt-2.5 grid gap-2" onSubmit={submit}>
      <MachineField
        label="Service address"
        value={value}
        problem={judged ? serviceUrlProblem(value) : ""}
        help="The whole address, up to the service's path, like https://external-service.dmp.cnna.io/api/assistant."
        inputMode="url"
        onChange={setValue}
        onLeave={() => setJudged(true)}
      />
      <div>
        <Button type="submit" variant="outline" aria-disabled={connection.saving}>
          Use this address
        </Button>
      </div>
    </form>
  );
};

/** The toggle's value: the service in use, or Custom while an address is being written. */
const choiceOf = (state: ConnectionState, writing: boolean): string =>
  writing ? "custom" : (serviceNameOf(state.current.serviceUrl) ?? "");

const ServicePicker = ({ state, connection }: Props): ReactNode => {
  const labelId = useId();
  const url = state.current.serviceUrl;
  const [writing, setWriting] = useState(() => serviceNameOf(url) === "custom");
  // Going back to the build's settings from below ends an address still being written.
  useEffect(() => {
    if (serviceNameOf(url) !== "custom") setWriting(false);
  }, [url]);
  const choice = choiceOf(state, writing);
  // Radix sends "" when the pressed item is pressed again; a service stays chosen until another is.
  const choose = (value: string): void => {
    const known = SERVICES.find((service) => service.name === value);
    if (value) setWriting(!known);
    if (known) void connection.chooseService(known.url);
  };
  return (
    <div data-slot="service-picker">
      <Eyebrow id={labelId} className="mb-1 block">
        Assistant service
      </Eyebrow>
      <ToggleGroup type="single" value={choice} onValueChange={choose} aria-labelledby={labelId}>
        {SERVICES.map((service) => (
          <ToggleGroupItem key={service.name} value={service.name}>
            {service.label}
          </ToggleGroupItem>
        ))}
        <ToggleGroupItem value="custom">Custom</ToggleGroupItem>
      </ToggleGroup>
      {choice === "custom" ? <CustomAddress state={state} connection={connection} /> : <Address url={url} />}
      <Notice notice={connection.notice} />
      <Fine className="mt-2">
        Generating, deploying and the tag readings all go through this service. Switching keeps you signed in.
      </Fine>
    </div>
  );
};

/** What the pool ID says about its region, which is why there is no field for one. */
const regionLine = (userPoolId: string): string => {
  const region = regionOf(userPoolId.trim());
  return region
    ? `Region ${region}, read from the part before the underscore.`
    : "The region is read from the part before the underscore.";
};

/** Under Save and sign out: while nothing has changed, why it does nothing; then, what comes after it. */
const signInNote = (changed: boolean): string =>
  changed
    ? "You sign in again afterwards, with an account from the pool above."
    : "Nothing to save yet: change the pool or the app client first.";

const SignInForm = ({ state, connection }: Props): ReactNode => {
  const [draft, setDraft] = useState<SignInIds>(() => ({
    userPoolId: state.current.userPoolId,
    clientId: state.current.clientId,
  }));
  const [judged, setJudged] = useState(false);
  const { problems, changed, savable } = signInDraft(draft, state.current);
  const shown = judged ? problems : NO_PROBLEMS;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setJudged(true);
    if (savable && !connection.saving) void connection.saveSignIn(draft);
  };
  return (
    <form noValidate data-slot="sign-in-form" className="mt-1.5 grid gap-2.5" onSubmit={submit}>
      <MachineField
        label="User pool ID"
        value={draft.userPoolId}
        problem={shown.userPoolId}
        help={regionLine(draft.userPoolId)}
        onChange={(userPoolId) => setDraft({ ...draft, userPoolId })}
        onLeave={() => setJudged(true)}
      />
      <MachineField
        label="App client ID"
        value={draft.clientId}
        problem={shown.clientId}
        help="The pool's app client without a secret, the kind a browser can sign in through."
        onChange={(clientId) => setDraft({ ...draft, clientId })}
        onLeave={() => setJudged(true)}
      />
      <div>
        <Button type="submit" variant="outline" aria-disabled={!savable || connection.saving}>
          Save and sign out
        </Button>
      </div>
      <Fine className="mb-0">{signInNote(changed)}</Fine>
    </form>
  );
};

/** Sign-in, one fold further down: the pool in use beside its name, its fields inside. */
const SignInSettings = ({ state, connection }: Props): ReactNode => (
  <Collapsible className="mt-3">
    <div className="flex flex-wrap items-baseline gap-x-2">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="none"
          data-slot="sign-in-toggle"
          className="group gap-[3px] px-0 py-[3px] font-display text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground aria-expanded:text-foreground"
        >
          Sign-in
          <Chevron className="group-aria-expanded:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <span className="font-mono text-xs text-muted-foreground">{state.current.userPoolId}</span>
    </div>
    <CollapsibleContent data-slot="sign-in-settings">
      {/* Keyed on what is in use, so going back to the build's values never leaves the old ones written here. */}
      <SignInForm key={`${state.current.userPoolId}/${state.current.clientId}`} state={state} connection={connection} />
    </CollapsibleContent>
  </Collapsible>
);

/** The build's pool, kept on one line because it is one machine value; or that the build has none. */
const BuildSignIn = ({ userPoolId }: { userPoolId: string }): ReactNode =>
  userPoolId ? (
    <>
      signs in with pool <span className="font-mono whitespace-nowrap">{userPoolId}</span>
    </>
  ) : (
    "has no sign-in"
  );

/** What going back would restore, said before it is pressed. */
const BuildLine = ({ state }: { state: ConnectionState }): ReactNode => (
  <Fine className="mt-1.5 mb-0">
    This build uses {serviceWords(state.build.serviceUrl)} and <BuildSignIn userPoolId={state.build.userPoolId} />.
    {signInOverridden(state) ? " Going back to its pool signs you out." : null}
  </Fine>
);

/** The way back to the build's own values, there only while something is overridden. */
const BuildValues = ({ state, connection }: Props): ReactNode =>
  anyOverride(state) ? (
    <div data-slot="build-values" className="mt-3.5 border-t border-border pt-3">
      <Button
        type="button"
        variant="outline"
        aria-disabled={connection.saving}
        onClick={connection.saving ? undefined : () => void connection.resetAll()}
      >
        Use this build's settings
      </Button>
      <BuildLine state={state} />
    </div>
  ) : null;

/** The closed row: the service by name and host, so the fold never hides what is in use. */
const ServiceSummary = ({ url }: { url: string }): ReactNode => (
  <span className="flex min-w-0 items-baseline gap-2">
    <span className="font-display text-sm text-foreground">{serviceLabel(serviceNameOf(url))}</span>
    <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{url ? hostOf(url) : "no address"}</span>
  </span>
);

const Connected = ({ state, connection }: Props): ReactNode => (
  <Collapsible data-slot="service-connection">
    <CollapsibleTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="none"
        data-slot="connection-toggle"
        className="group w-full justify-start gap-2 px-0 py-1 font-normal hover:bg-transparent"
      >
        <ServiceSummary url={state.current.serviceUrl} />
        <Chevron className="ml-auto group-aria-expanded:rotate-180" />
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent data-slot="connection" className="pt-2.5">
      <ServicePicker state={state} connection={connection} />
      <SignInSettings state={state} connection={connection} />
      <BuildValues state={state} connection={connection} />
    </CollapsibleContent>
  </Collapsible>
);

export const ServiceConnection = ({ connection }: { connection: ConnectionPanel }): ReactNode => (
  <FieldSet>
    <FieldLegend>Service connection</FieldLegend>
    {connection.state ? (
      <Connected state={connection.state} connection={connection} />
    ) : (
      <Notice notice={connection.notice} />
    )}
  </FieldSet>
);
