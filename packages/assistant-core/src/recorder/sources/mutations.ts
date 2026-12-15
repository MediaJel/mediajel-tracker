import { guard } from "@mediajel/tracker-core/utils/guard";
import { Source } from "@mediajel/assistant-core/recorder/source";
import { selectorFor } from "@mediajel/assistant-core/recorder/selector";
import { maskText } from "@mediajel/assistant-core/session/masking";
import { DomSnapshotItem } from "@mediajel/assistant-core/types";

/**
 * The confirmation the page shows the customer — "Thank you", "Order #1042" — is sometimes
 * the only machine-visible signal a site has. One observer on the whole document, batched to
 * 300ms, keeping only added text that matches the confirmation shapes, capped per page.
 */

const CONFIRMATION_RE = /thank|order|confirm|receipt|success|complete|purchased|#\s?\d{3,}|(?:\$|€|£)\s?\d/i;
const BATCH_MS = 300;
const MAX_ITEMS_PER_PAGE = 200;

/** The element a mutated node belongs to: itself, or a text node's parent. */
const elementOf = (node: Node): Element | null => {
  if (node instanceof Text) return node.parentElement;
  return node instanceof Element ? node : null;
};

/** The node's text, whitespace collapsed — when it reads like a confirmation. */
const confirmationText = (node: Node): string | null => {
  const text = (node.textContent ?? "").trim().replace(/\s+/g, " ");
  return text.length >= 3 && CONFIRMATION_RE.test(text) ? text : null;
};

export const mutationsSource: Source = ({ page, emit }) => {
  if (typeof MutationObserver !== "function") return () => undefined;

  let pending: DomSnapshotItem[] = [];
  let captured = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flushBatch = guard((): void => {
    timer = null;
    if (pending.length === 0) return;
    const items = pending.slice(0, 12);
    pending = [];
    emit(
      {
        kind: "dom",
        items,
        summary: `page showed "${items[0].text.slice(0, 60)}"${items.length > 1 ? ` +${items.length - 1} more` : ""}`,
      },
      { scoreText: items.map((item) => item.text).join(" ") },
    );
  }, "mutations-batch");

  const capture = (el: Element, text: string): void => {
    captured += 1;
    pending.push({ selector: selectorFor(el), text: maskText(text.slice(0, 160)) });
    if (timer === null) timer = setTimeout(flushBatch, BATCH_MS);
  };

  const considerText = (el: Element, node: Node): void => {
    const text = confirmationText(node);
    if (text !== null) capture(el, text);
  };

  const consider = (node: Node): void => {
    if (captured >= MAX_ITEMS_PER_PAGE) return;
    const el = elementOf(node);
    if (el && !page.isOwn(el)) considerText(el, node);
  };

  const observer = new MutationObserver(
    guard((records) => {
      for (const record of records) {
        if (record.type === "characterData") consider(record.target);
        else for (const node of Array.from(record.addedNodes)) consider(node);
      }
    }, "mutations-record"),
  );
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  return () => {
    observer.disconnect();
    if (timer !== null) clearTimeout(timer);
  };
};
