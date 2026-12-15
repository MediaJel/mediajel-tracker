import { PageContext } from "@mediajel/assistant-core/context";
import { TimelineEvent } from "@mediajel/assistant-core/types";

/**
 * What a recording source is handed and what it hands back — the contract between the engine
 * (recorder.ts) and each source, in a module of its own so the sources never import the engine
 * that imports them.
 */

/** A timeline event as a source produces it: everything but the stamps. */
export type DraftEvent = TimelineEvent extends infer E
  ? E extends TimelineEvent
    ? Omit<E, "id" | "t" | "pageId" | "score">
    : never
  : never;

export interface SourceHost {
  page: PageContext;
  /** Append one event. `flush` marks the events a crash must not lose. */
  emit(draft: DraftEvent, opts?: { flush?: boolean; scoreText?: string }): void;
  /** The recording crossed into a new page/route; returns the new page id. */
  newPage(url: string, title?: string): string;
  pageId(): string;
}

export type Source = (host: SourceHost) => () => void;
