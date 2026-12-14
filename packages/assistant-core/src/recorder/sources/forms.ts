import { guard } from "@mediajel/tracker-core/utils/guard";
import { Source, SourceHost } from "@mediajel/assistant-core/recorder/source";
import { selectorFor } from "@mediajel/assistant-core/recorder/selector";
import { maskValue } from "@mediajel/assistant-core/session/masking";
import { FormFieldSnapshot } from "@mediajel/assistant-core/types";

/**
 * Capture-phase submit listener: sees the form even when the page's own handler calls
 * preventDefault (SPAs almost always do). Values go through the mask at capture — a raw email
 * or card number never reaches the timeline.
 */

const MAX_FIELDS = 30;

/** Buttons and unnamed controls carry nothing a tag reads. */
const recordable = (input: HTMLInputElement): boolean =>
  Boolean(input.name) && input.type !== "submit" && input.type !== "button";

const snapshot = (input: HTMLInputElement): FormFieldSnapshot => ({
  name: input.name,
  type: input.type ?? "",
  value: input.type === "password" ? "<masked>" : maskValue(input.name, String(input.value ?? "")),
});

const fieldsOf = (form: HTMLFormElement): FormFieldSnapshot[] =>
  (Array.from(form.elements) as HTMLInputElement[]).filter(recordable).slice(0, MAX_FIELDS).map(snapshot);

const recordForm = (form: HTMLFormElement, emit: SourceHost["emit"]): void => {
  const fields = fieldsOf(form);
  const names = fields.map((field) => field.name);
  emit(
    {
      kind: "form",
      selector: selectorFor(form),
      action: form.getAttribute("action") ?? "",
      method: (form.getAttribute("method") ?? "get").toLowerCase(),
      fields,
      summary: `submit ${selectorFor(form)} (${names.join(", ")})`,
    },
    { flush: true, scoreText: names.join(" ") },
  );
};

export const formsSource: Source = ({ page, emit }) => {
  const onSubmit = guard((event: Event): void => {
    if (page.isOwn(event)) return;
    if (event.target instanceof HTMLFormElement) recordForm(event.target, emit);
  }, "forms-record");

  document.addEventListener("submit", onSubmit, true);
  return () => document.removeEventListener("submit", onSubmit, true);
};
