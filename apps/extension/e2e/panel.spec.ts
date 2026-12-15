import { Page, expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

import { PREVIEW_PORT, Server, serveStatic } from "./servers";

/**
 * The visual matrix: every screen the side panel and the popup can show, in both themes, drawn
 * against the stubbed `chrome` in `stub/chrome-stub.js` and compared pixel for pixel with the
 * reference under `__screenshots__`. These are the "before" pictures of a UI rebuild: a change
 * that moves a pixel has to say so by updating them.
 *
 * The clock is pinned to the instant the stub's data is built around, so the recording's elapsed
 * time, "2 hours ago" and the day axis never move between runs.
 */

/** The stub's `NOW`. */
const FIXED_TIME = new Date("2026-09-16T15:00:00Z");
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

interface Scenario {
  name: string;
  /** Which page to open; the side panel unless said otherwise. */
  page?: "sidepanel" | "popup";
  /** The viewport's width: the side panel's 400px unless said otherwise — a panel dragged wide is 800. */
  width?: number;
  /** Selectors that must all be on screen before the picture is taken. */
  ready: string[];
  /** What to do after the page loads to reach the screen — a click, a sign-in. */
  act?(page: Page): Promise<void>;
}

const click =
  (selector: string) =>
  async (page: Page): Promise<void> => {
    await page.locator(selector).first().click();
  };

const answerSignIn = async (page: Page): Promise<void> => {
  await page.locator("input[autocomplete=username]").fill("j.doe");
  await page.locator("input[type=password]").fill("correct horse battery staple");
  await page.locator("button[type=submit]").click();
};

const openJobs = click("button[title='Your jobs']");
/** Open the first reading's configuration slip. */
const openConfig = click("[data-slot=tag-config-toggle]");
/** terrabis.co's tag, as an engineer would paste it into the simulator. */
const TERRABIS_URL =
  "https://tags.cnna.io/?appId=5f976cbb-7d29-46ce-bf07-0f701478d800&environment=dutchie&s1=bLeKC3ply8HYzQ1WC-afAA&s2.pv=ezo6F0kqQm2p&s3.pv=TerrabisMundelein-S3.PV&s3.tr=TerrabisMundelein-S3.TR&version=2&plugin=googleAds&conversionId=AW-17979043318";

/** Open the simulator and write a URL into it. */
const simulateUrl =
  (url: string) =>
  async (page: Page): Promise<void> => {
    await page.locator("[data-slot=simulator-toggle]").click();
    await page.locator("#mj-simulate-url").fill(url);
    await page.locator("#mj-simulate-url").blur();
  };

/** The simulator with a URL written, showing the configuration as the object the tag builds. */
const simulateObject = async (page: Page): Promise<void> => {
  await simulateUrl(TERRABIS_URL)(page);
  await page.locator("[data-slot=simulator-config] button", { hasText: "Config object" }).click();
};

/** Open the first reading's configuration and start editing it, with one value changed. */
const editConfig = async (page: Page): Promise<void> => {
  await openConfig(page);
  await page.locator("[data-slot=tag-config] button", { hasText: "Edit" }).first().click();
  // A value is a one-row textarea that grows as it wraps; Environment alone is an input.
  const field = page
    .locator("[data-slot=config-edit] dt", { hasText: "Dstillery page-view" })
    .locator("xpath=following-sibling::dd[1]//textarea");
  await field.fill("Terrabis-Edited-PV");
  await field.blur();
};

/** The same edit, read as the object the block merges into `window.overrides`. */
const editObject = async (page: Page): Promise<void> => {
  await editConfig(page);
  await page.locator("[data-slot=config-edit] button", { hasText: "Config object" }).click();
};

/** The tried edit's configuration, with Deploy asked for: the receipt of what the commit would do. */
const openDeploy = async (page: Page): Promise<void> => {
  await openConfig(page);
  await page.locator("[data-slot=tag-config] button", { hasText: "Deploy…" }).click();
  await page.locator("[data-slot=overrides-deploy] [data-slot=overrides-block]").scrollIntoViewIfNeeded();
  // The pointer is left where the button was; after the scroll that is over the chart, whose tooltip would show.
  await page.mouse.move(0, 0);
};

/** A committed edit's configuration, scrolled to the stamp under it. */
const openDeployed = async (page: Page): Promise<void> => {
  await openConfig(page);
  await page.locator("[data-slot=overrides-deployed]").scrollIntoViewIfNeeded();
};

/** Choose a view by its tab. */
const openView = (view: "analytics" | "events" | "setup") => click(`[data-view=${view}]`);

/** The ledger with the tag's own record event opened into its receipt. */
const openRecord = async (page: Page): Promise<void> => {
  await openView("events")(page);
  await page.locator("[data-slot=ledger-row]", { hasText: "record" }).first().locator("button").first().click();
};

/** The ledger with the newest page view chosen — a receipt of plain fields, their type chips and entities. */
const openPageView = async (page: Page): Promise<void> => {
  await openView("events")(page);
  await page.locator("[data-slot=ledger-row]", { hasText: "Page view" }).first().locator("button").first().click();
};

/** The ledger filtered to one family by its toggle. */
const filterEvents =
  (family: string) =>
  async (page: Page): Promise<void> => {
    await openView("events")(page);
    await page.locator("[data-slot=ledger-filter] button", { hasText: family }).first().click();
  };
/** The ledger with the other vendors' trackers opened. */
const openForeign = async (page: Page): Promise<void> => {
  await openView("events")(page);
  await page.locator("button", { hasText: "Other trackers on this page" }).first().click();
};

/**
 * Settings with Service connection opened, and whatever else the picture needs done inside it,
 * scrolled to the foot where the section is. The pointer is moved off, so nothing shows a hover.
 */
const openConnection =
  (then?: (page: Page) => Promise<void>) =>
  async (page: Page): Promise<void> => {
    await page.locator("button[aria-label=Settings]").click();
    await page.locator("[data-slot=connection-toggle]").click();
    await then?.(page);
    await page.locator("[aria-label='Assistant settings'] button", { hasText: "Done" }).scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
  };

/** Custom chosen, and an address written that is refused: plain http to a host that is not this machine. */
const writeRefusedAddress = async (page: Page): Promise<void> => {
  await page.locator("[data-slot=service-picker] button", { hasText: "Custom" }).click();
  const field = page.locator("[data-slot=custom-service] input");
  await field.fill("http://assistant.example.com/api/assistant");
  await field.blur();
};

/**
 * Verify approved, which reads both candidate files from the repo, then the advertiser's file
 * chosen over the suggested site file.
 */
const chooseAdvertiserFile = async (page: Page): Promise<void> => {
  await openView("setup")(page);
  await page.locator("button", { hasText: "Approve and continue" }).click();
  const advertiser = page.locator("[data-slot=radio-group-item]", { hasText: "Everywhere this advertiser runs" });
  await advertiser.getByText("A hand-written tag is here").waitFor();
  await advertiser.click();
  await page.locator("[role=note]", { hasText: /can.t replace it:/ }).scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
};

/** A job screen is ready when its section is drawn under the strip. */
const job = (selector: string): string[] => [selector, "[data-slot=view-tabs]"];
/** A job scenario lives on the setup view; the stub opens on Overview. */
const setup = (name: string, ready: string): Scenario => ({ name, ready: job(ready), act: openView("setup") });

const SCENARIOS: Scenario[] = [
  { name: "loading", ready: ["[data-slot=skeleton]"] },
  { name: "sign-in", ready: ["form input[autocomplete=username]"] },
  { name: "sign-in-challenge", ready: ["form input[inputmode=numeric]"], act: answerSignIn },
  { name: "no-site", ready: ["[data-slot=section-footer]"] },
  { name: "jobs-empty", ready: ["ol[aria-label='Your jobs'] p"], act: openJobs },
  { name: "jobs-3", ready: ["ol[aria-label='Your jobs'] li:nth-child(3)"], act: openJobs },
  setup("job-home", "[data-slot=goals]"),
  setup("job-recording", "[data-slot=rec]"),
  setup("job-review-suggest", "[data-slot=card]"),
  setup("job-review-pinpoint", "li[data-pinned]"),
  setup("job-generating", "[data-slot=working]"),
  setup("job-result", "table[aria-label='Field coverage']"),
  setup("job-verify-waiting", "[data-slot=working]"),
  setup("job-verify-ok", "[data-verdict=ok]"),
  setup("job-verify-problems", "li[data-bad]"),
  setup("job-deploy", "[data-slot=radio-group]"),
  // A tag another org owns: refused at the top of the job, and again where the commit is chosen.
  // Everything else about the job is unchanged — recording and proving are still offered.
  setup("job-home-refused", "[data-slot=setup-refusal]"),
  setup("job-deploy-refused", "[data-slot=action-consequence][data-blocked]"),
  // A hand-written file the assistant may not replace: why, in the panel, and Deploy held where it is.
  { name: "job-deploy-kept", ready: job("[data-slot=action-consequence][data-blocked]"), act: chooseAdvertiserFile },
  setup("job-done", "[data-slot=links]"),
  { name: "settings", ready: ["[aria-label='Assistant settings']"], act: click("button[aria-label=Settings]") },
  // Service connection: staging stamped in the letterhead; an address refused; another pool's sign-in.
  {
    name: "settings-connection",
    ready: ["[data-slot=build-values]", "[data-slot=service-mark]"],
    act: openConnection(),
  },
  {
    name: "settings-connection-custom",
    ready: ["[data-slot=custom-service] [role=alert]"],
    act: openConnection(writeRefusedAddress),
  },
  {
    name: "settings-connection-sign-in",
    ready: ["[data-slot=sign-in-form]", "[data-slot=service-mark]"],
    act: openConnection(click("[data-slot=sign-in-toggle]")),
  },
  { name: "overview-staging", ready: ["[data-slot=service-mark]", "[data-slot=tally]"] },
  { name: "confirm-reset", ready: ["[data-slot=alert-dialog-content]"], act: click("button[aria-label='Start over']") },
  { name: "overview-listening", ready: ["[data-slot=overview] [data-slot=tally-note]"] },
  { name: "overview-no-tags", ready: ["[data-slot=overview] [data-slot=tally-note]"] },
  { name: "overview-loading", ready: ["[data-slot=overview][aria-busy=true] [data-slot=skeleton]"] },
  { name: "overview-error", ready: ["[data-slot=overview] [data-slot=tally-note][data-problem]"] },
  { name: "overview-not-configured", ready: ["[data-slot=overview] [data-slot=tally-note]"] },
  { name: "overview-4-tags", ready: ["[data-slot=tally][data-many]"] },
  {
    name: "overview-refreshing",
    ready: ["[data-slot=tally][data-stale]"],
    act: click("[data-slot=tally-unread] button"),
  },
  { name: "overview-quiet-week", ready: ["[data-slot=tally-sentence]"] },
  { name: "overview-config", ready: ["[data-slot=tag-config] pre"], act: openConfig },
  { name: "overview-simulate", ready: ["[data-slot=simulator-form]"], act: click("[data-slot=simulator-toggle]") },
  { name: "overview-simulate-url", ready: ["[data-slot=simulator-config] dl"], act: simulateUrl(TERRABIS_URL) },
  { name: "overview-simulate-object", ready: ["[data-slot=config-object]"], act: simulateObject },
  {
    name: "overview-simulate-refused",
    ready: ["[data-slot=simulator-refusal]"],
    act: simulateUrl("https://widget.example.com/loader.js?appId=a"),
  },
  { name: "overview-simulating", ready: ["[data-slot=simulating] [data-slot=simulator-status]"] },
  { name: "overview-simulating-paused", ready: ["[data-slot=simulating][data-paused]"] },
  { name: "overview-simulating-silent", ready: ["[data-slot=simulator-status][data-problem]"] },
  { name: "overview-config-edit", ready: ["[data-slot=config-edit] dl"], act: editConfig },
  { name: "overview-config-edit-deployed", ready: ["[data-slot=config-edit] dl"], act: editConfig },
  { name: "overview-config-object", ready: ["[data-slot=config-edit] [data-slot=config-object]"], act: editObject },
  { name: "overview-config-trying", ready: ["[data-slot=tag-config] pre"], act: openConfig },
  { name: "overview-config-late", ready: ["[data-slot=tag-config-late]"], act: openConfig },
  {
    name: "overview-config-deploy",
    ready: ["[data-slot=overrides-deploy] [data-slot=overrides-block]"],
    act: openDeploy,
  },
  { name: "overview-config-deployed", ready: ["[data-slot=overrides-deployed]"], act: openDeployed },
  { name: "config-script-only", ready: ["[data-slot=tag-config] pre"], act: openConfig },
  { name: "events-empty", ready: ["[data-slot=ledger-empty]"], act: openView("events") },
  { name: "events-live", ready: ["[data-slot=ledger-page] ~ [data-slot=ledger-page]"], act: openView("events") },
  { name: "events-detail", ready: ["[data-slot=ledger-detail] [data-slot=badge]"], act: openRecord },
  { name: "events-wide", width: 800, ready: ["[data-slot=ledger-unchosen]"], act: openView("events") },
  { name: "events-wide-detail", width: 800, ready: ["[data-slot=ledger-detail] [data-slot=badge]"], act: openRecord },
  { name: "events-wide-pageview", width: 800, ready: ["[data-slot=ledger-detail] table"], act: openPageView },
  { name: "events-dropped", ready: ["[data-slot=ledger-dropped]"], act: openView("events") },
  { name: "events-error", ready: ["[data-slot=ledger-empty]"], act: openView("events") },
  { name: "events-partners", ready: ["[data-slot=ledger][data-family=partner]"], act: filterEvents("Partners") },
  { name: "events-custom-tag", ready: ["[data-slot=ledger][data-family=custom]"], act: filterEvents("Custom") },
  { name: "events-foreign", ready: ["[data-slot=ledger-foreign] [data-slot=ledger-row]"], act: openForeign },
  { name: "events-two-tags", ready: ["[data-slot=ledger][data-family=partner]"], act: filterEvents("Partners") },
  { name: "analytics-1", ready: ["[data-slot=analytics] [data-slot=chart] svg"], act: openView("analytics") },
  {
    name: "analytics-3",
    ready: ["[data-slot=analytics] [data-slot=alert]", "[data-slot=analytics] [data-slot=chart] svg"],
    act: openView("analytics"),
  },
  { name: "analytics-daily-null", ready: ["[data-slot=analytics] [data-slot=days] p"], act: openView("analytics") },
  { name: "analytics-listening", ready: ["[data-slot=analytics] [data-slot=tally-note]"], act: openView("analytics") },
  { name: "analytics-no-tags", ready: ["[data-slot=analytics] [data-slot=tally-note]"], act: openView("analytics") },
  {
    name: "analytics-error",
    ready: ["[data-slot=analytics] [data-slot=tally-note][data-problem]"],
    act: openView("analytics"),
  },
  {
    name: "analytics-not-configured",
    ready: ["[data-slot=analytics] [data-slot=tally-note]"],
    act: openView("analytics"),
  },
  { name: "popup-out", page: "popup", ready: ["form input[autocomplete=username]"] },
  { name: "popup-in", page: "popup", ready: ["dl"] },
  { name: "popup-in-staging", page: "popup", ready: ["dl", "[data-slot=service-mark]"] },
  { name: "sign-in-custom-pool", ready: ["[data-slot=custom-sign-in]", "[data-slot=service-mark]"] },
];

let site: Server;

test.beforeAll(async () => {
  execFileSync(process.execPath, [path.join(__dirname, "build-preview.mjs")], { stdio: "inherit" });
  site = await serveStatic(path.join(__dirname, "out/site"), PREVIEW_PORT);
});

test.afterAll(async () => {
  await site?.close();
});

interface Media {
  colorScheme: Theme;
  reducedMotion?: "reduce" | "no-preference";
}

/** Opens a scenario's page with the clock pinned, reaches its screen, and waits for it to settle. */
const open = async (page: Page, scenario: Scenario, media: Media): Promise<void> => {
  await page.emulateMedia(media);
  await page.clock.setFixedTime(FIXED_TIME);
  if (scenario.width) await page.setViewportSize({ width: scenario.width, height: 1000 });
  const file = scenario.page ?? "sidepanel";
  await page.goto(`${site.url}/${file}.html?scenario=${scenario.name}&theme=${media.colorScheme}`);
  await scenario.act?.(page);
  for (const selector of scenario.ready) await page.locator(selector).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
};

const disabledCount = (page: Page): Promise<number> =>
  page.evaluate(() => document.querySelectorAll("[disabled]").length);

for (const scenario of SCENARIOS) {
  for (const colorScheme of THEMES) {
    test(`${scenario.name} · ${colorScheme}`, async ({ page }) => {
      await open(page, scenario, { colorScheme });
      expect(await disabledCount(page), "nothing on the screen is disabled").toBe(0);
      await expect(page).toHaveScreenshot(`${scenario.name}-${colorScheme}.png`);
    });
  }
}

test("job-recording holds still under prefers-reduced-motion", async ({ page }) => {
  const recording = SCENARIOS.find((scenario) => scenario.name === "job-recording")!;
  await open(page, recording, { colorScheme: "light", reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  const first = await page.screenshot({ animations: "allow" });
  await page.waitForTimeout(1900);
  const second = await page.screenshot({ animations: "allow" });
  expect(first.equals(second), "two seconds apart, nothing moved").toBe(true);
});
