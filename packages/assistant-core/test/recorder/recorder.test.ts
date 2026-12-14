import { afterEach, describe, expect, test } from "bun:test";

import { Recorder, RecorderSink, createRecorder } from "@mediajel/assistant-core/recorder/recorder";
import { TimelineEvent, WidgetPage } from "@mediajel/assistant-core/types";

import { makePageContext, sleep } from "../helpers";

/**
 * The engine with all eleven sources installed on the real (happy-dom) window: what it stamps
 * on every event, that the sources it installs actually record, and that stopping takes every
 * patch back off the page.
 */

interface Captured {
  sink: RecorderSink;
  events: TimelineEvent[];
  pages: WidgetPage[];
  flushes: () => number;
}

const capture = (): Captured => {
  const events: TimelineEvent[] = [];
  const pages: WidgetPage[] = [];
  let flushes = 0;
  const sink: RecorderSink = {
    event: (event) => events.push(event),
    page: (page) => pages.push(page),
    flush: () => {
      flushes += 1;
    },
  };
  return { sink, events, pages, flushes: () => flushes };
};

/** Milliseconds since the recording started, ticking by one per read. */
const clock = (): (() => number) => {
  let t = 0;
  return () => (t += 1);
};

const submitForm = (fields: Record<string, string>): void => {
  const form = document.createElement("form");
  form.id = "checkout";
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  const button = document.createElement("input");
  button.type = "submit";
  button.name = "go";
  form.appendChild(button);
  document.body.appendChild(form);
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  form.remove();
};

describe("createRecorder", () => {
  let recorder: Recorder | null = null;

  afterEach(() => {
    recorder?.stop();
    recorder = null;
    document.body.replaceChildren();
  });

  test("start opens a page and stamps every event with its id, a time and a score", () => {
    const { sink, events, pages } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });

    recorder.start();

    expect(recorder.running()).toBe(true);
    expect(pages).toHaveLength(1);
    expect(pages[0].url).toBe(window.location.href);
    expect(events[0]).toMatchObject({ kind: "page", pageId: pages[0].id, summary: `page ${window.location.href}` });
    const platform = events.find((event) => event.kind === "platform");
    expect(platform).toMatchObject({ pageId: pages[0].id });
    expect(typeof platform?.score).toBe("number");
    expect(platform?.t).toBeGreaterThan(events[0].t);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
  });

  test("starting twice installs nothing twice", () => {
    const { sink, pages } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });

    recorder.start();
    recorder.start();

    expect(pages).toHaveLength(1);
  });

  test("a submitted form is recorded with its named fields, values masked and buttons left out", () => {
    const { sink, events } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });
    recorder.start();

    submitForm({ email: "jane.doe@example.com", zip: "60601" });

    const form = events.find((event) => event.kind === "form");
    expect(form).toBeDefined();
    if (form?.kind !== "form") return;
    expect(form.fields.map((field) => field.name)).toEqual(["email", "zip"]);
    expect(JSON.stringify(form.fields)).not.toContain("jane.doe@example.com");
    expect(form.summary).toBe("submit #checkout (email, zip)");
  });

  test("a confirmation the page shows is recorded once the batch settles", async () => {
    const { sink, events } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });
    recorder.start();

    const note = document.createElement("p");
    note.textContent = "Thank you!   Your order #10421 is confirmed.";
    document.body.appendChild(note);
    const plain = document.createElement("p");
    plain.textContent = "Free shipping on everything";
    document.body.appendChild(plain);
    await sleep(400);

    const dom = events.filter((event) => event.kind === "dom");
    expect(dom).toHaveLength(1);
    if (dom[0].kind !== "dom") return;
    expect(dom[0].items.map((item) => item.text)).toEqual(["Thank you! Your order #10421 is confirmed."]);
  });

  test("a message from an embedded frame is recorded; the sandbox's own control messages are not", async () => {
    const { sink, events } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });
    recorder.start();

    window.postMessage({ __mj: "ready" }, "*");
    window.postMessage({ orderId: "T4821", total: 84 }, "*");
    window.postMessage(42, "*");
    await sleep(50);

    const messages = events.filter((event) => event.kind === "message");
    expect(messages).toHaveLength(1);
    expect(messages[0].summary).toContain("(orderId, total)");
  });

  test("stop flushes the sink and takes every patch back off the page", () => {
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    const pushState = history.pushState;
    const { sink, events, flushes } = capture();
    recorder = createRecorder({ page: makePageContext(), sink, now: clock() });

    recorder.start();
    expect(XMLHttpRequest.prototype.open).not.toBe(open);
    recorder.stop();

    expect(recorder.running()).toBe(false);
    expect(flushes()).toBe(1);
    expect(XMLHttpRequest.prototype.open).toBe(open);
    expect(XMLHttpRequest.prototype.send).toBe(send);
    expect(history.pushState).toBe(pushState);
    const before = events.length;
    submitForm({ email: "late@example.com" });
    expect(events).toHaveLength(before);
  });
});
