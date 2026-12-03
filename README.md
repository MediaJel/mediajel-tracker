<h1 align="center"><strong>Mediajel universal tracker</strong></h1>

<div align="center"><img src="https://github.com/MediaJel/mediajel-tracker/raw/staging/public/logo.png"width="200" height="200" /></div>

<p align="center">
  A <a href="https://bun.sh">Bun</a> + <a href="https://turbo.build/repo">Turborepo</a> monorepo
  housing the MediaJel universal tracking <strong>tag</strong> and an interactive
  <strong>training site</strong> that grades real events against a local Snowplow Micro pipeline.
</p>

---

## Table of contents

- [Overview](#overview)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
  - [Expected logs](#expected-logs)
  - [Ports & URLs](#ports--urls)
  - [Scripts](#scripts)
- [Tag parameters](#tag-parameters)
  - [Core](#core)
  - [E-commerce](#e-commerce)
  - [Sign-up](#sign-up)
  - [Plugins](#plugins)
  - [Google Ads click IDs (rollout list)](#google-ads-click-ids-rollout-list)
  - [Impressions / DSP macros](#impressions--dsp-macros)
  - [Audience segments](#audience-segments)
  - [Control & debugging](#control--debugging)
  - [Accepted but not used](#accepted-but-not-used)
  - [`window.overrides`](#windowoverrides)
  - [Examples](#examples)
- [Runtime `window.*` API](#runtime-window-api)
- [Privacy & compliance](#privacy--compliance)
  - [Standards & signals honored](#standards--signals-honored)
  - [Layer 1 — edge opt-out gate (this tag)](#layer-1--edge-opt-out-gate-this-tag)
  - [Data posture (when not opted out)](#data-posture-when-not-opted-out)
  - [Layer 2 — server-side opt-out (reactive removal)](#layer-2--server-side-opt-out-reactive-removal)
  - [Hardening backlog](#hardening-backlog)
- [Deployment](#deployment)
- [Tech stack](#tech-stack)

## Overview

The **tag** (`apps/tracker`) is a small, plug-and-play script you drop onto a site. Out of the box
it collects page views and e-commerce events (and impressions for DSPs) and ships them to a Snowplow
collector. It is configured entirely through **query-string parameters on the script URL** and can
be extended at runtime via a small `window.*` API.

The **training site** (`apps/integrations`) is an interactive, hands-on app that teaches the tag's
event model. Lessons and exercises run the locally-built tag inside a sandboxed iframe and grade
the resulting events against a **Snowplow Micro** instance running in Docker — all on one origin so
there is no CORS to fight.

Shared logic (the Snowplow tracker core, the 40+ platform integrations, the Iglu schemas, and the
lint/TS configs) lives in `packages/*`.

## Project structure

```text
mediajel-tracker/
├── apps/
│   ├── tracker/                  # The universal tracking tag (deployed to tags.cnna.io)
│   │   ├── src/
│   │   │   ├── index.ts          #   Tag entry: privacy gate → context → tracker → adapters
│   │   │   ├── adapters/         #   ecommerce / impressions adapters + window.* API wiring
│   │   │   └── scripts/          #   generate-environments codegen
│   │   ├── server/               #   Tiny Express dev server for the built tag (:3000)
│   │   ├── public/               #   index.test.html test harness page
│   │   ├── cypress/              #   E2E tests
│   │   ├── deploy/               #   pre/post-deploy hooks (AWS S3 / CloudFront)
│   │   └── dist/                 #   Parcel build output (generated, gitignored)
│   │
│   └── integrations/             # Interactive training site (React + Bun server)
│       ├── src/                  #   App.tsx, lessons.tsx, exercises.tsx, components, theme
│       ├── public/               #   index.html template
│       ├── server.ts             #   Bun dev server + same-origin Micro/tag proxy (:4321)
│       └── dist/                 #   Parcel build output (generated, gitignored)
│
├── packages/
│   ├── tracker-core/             # Core Snowplow tracking, segment builder, context, logger, utils
│   ├── tracker-environments/     # 40+ per-platform data sources (jane, shopify, dutchie, …)
│   ├── iglu-schemas/             # Vendored com.mediajel.* Iglu schemas (offline fallback)
│   ├── eslint-config/            # Shared ESLint config
│   └── tsconfig/                 # Shared TypeScript configs (base.json, react.json)
│
├── scripts/dev.ts                # `bun run dev` orchestrator (schemas → Micro → tag → site)
├── infra/micro/                  # Snowplow Micro config + Iglu resolver
├── docker-compose.yml            # Snowplow Micro service
├── turbo.json                    # Turborepo task pipeline
├── bunfig.toml                   # Bun config (hoisted linker — required by Parcel)
└── package.json                  # Workspaces + root scripts (Bun 1.3.8)
```

| Workspace | Package name | What it is |
|---|---|---|
| `apps/tracker` | `mediajel-tracker` | The deployable universal tag (Parcel-bundled). |
| `apps/integrations` | `@mediajel/integrations` | Interactive training site that grades against Snowplow Micro. |
| `packages/tracker-core` | `@mediajel/tracker-core` | Snowplow tracker, segment builder, context parsing, logger, utils. |
| `packages/tracker-environments` | `@mediajel/tracker-environments` | Per-platform e-commerce data sources (40+ integrations). |
| `packages/iglu-schemas` | `@mediajel/iglu-schemas` | Vendored Iglu JSON schemas; offline fallback for Micro. |
| `packages/eslint-config` | `@mediajel/eslint-config` | Shared ESLint rules. |
| `packages/tsconfig` | `@mediajel/tsconfig` | Shared TypeScript configs. |

## Prerequisites

| Tool | Version | Why |
|---|---|---|
| [Bun](https://bun.sh) | **1.3.8** | Package manager, workspace tool, and runtime for the dev servers. |
| [Node.js](https://nodejs.org) | LTS | Parcel's CLI uses a Node internal Bun lacks; builds are wrapped via `scripts/run-parcel.mjs`. |
| [Docker](https://www.docker.com) | recent | Runs **Snowplow Micro** (the local event collector + validator). |

> **Note:** `bunfig.toml` pins the **hoisted** node-modules linker. Bun's default isolated linker
> breaks Parcel's plugin resolution, so do not change it.

A tag build refuses to run without `MJ_PRODUCTION_COLLECTOR_URL` and `MJ_STAGING_COLLECTOR_URL`
(see [Deployment](#deployment)). `bun run dev` sets both to the training site's own origin, so local
development needs no `.env`; to build the tag on its own, set them yourself, e.g. to Micro's rig:
`MJ_PRODUCTION_COLLECTOR_URL=//localhost:4330 MJ_STAGING_COLLECTOR_URL=//localhost:4330 bun run tracker:build`.

## Getting started

```bash
bun install
bun run dev
```

`bun run dev` runs the orchestrator in [`scripts/dev.ts`](scripts/dev.ts), which brings up the whole
stack in order:

1. **Sync Iglu schemas** — best-effort; keeps the vendored mirrors if there's no registry access.
2. **Start Snowplow Micro** via Docker Compose.
3. **Wait for Micro** to report healthy on `:9090`.
4. **Build the tag** (`apps/tracker`) so the site can serve it at `/tag`.
5. **Launch the training site** (Parcel watch + Bun dev server with the Micro proxy).

When you `Ctrl-C`, the site stops but **Micro is left running** for fast restarts — stop it with
`bun run micro:down`.

### Expected logs

A healthy `bun run dev` prints:

```text
▸ Syncing Iglu schemas (best-effort)…
▸ Starting Snowplow Micro (docker compose)…
▸ Waiting for Micro on :9090 …
✓ Micro ready
▸ Building the tag (apps/tracker) for /tag …
✨ Built in 641ms                      # Parcel build summary + chunk list
▸ Launching the training site …

  ▸ Integrations training site →  http://localhost:4321
  ▸ Snowplow Micro proxied at  →  http://localhost:9090
```

Then open **http://localhost:4321**.

Common failure lines and what they mean:

```text
✗ docker compose up failed — is Docker running? (start Docker Desktop and retry)
✗ Micro did not become healthy. Check `bun run micro:logs`.
✗ tag build failed
(Micro left running — `bun run micro:down` to stop it.)   # printed on Ctrl-C
```

### Ports & URLs

| Service | URL | Started by |
|---|---|---|
| Integrations training site | http://localhost:4321 | `bun run dev` / `dev:site` |
| Snowplow Micro (collector + REST API) | http://localhost:9090 | `bun run dev` / `micro:up` |
| Tracker tag (Parcel watch) | http://localhost:1235 | `apps/tracker` `dev` |
| Tracker dev server (serves `dist/`) | http://localhost:3000 | `apps/tracker` `dev` |
| Tracker test page | http://localhost:1234 | `apps/tracker` `dev` |

The integrations server keeps the app, the built tag, and Micro on **one origin**. It serves the
tag at `/tag/*`, proxies the collector + `/micro/*` to Micro, and exposes a few mock endpoints used
by lessons/exercises: `/mock/orders`, `/api/checkout`, `/api/signup`.

### Scripts

Root (`package.json`):

| Command | Description |
|---|---|
| `bun run dev` | Full stack: schemas → Micro → build tag → training site. |
| `bun run dev:site` | Training site only (`turbo run dev --filter=@mediajel/integrations`). |
| `bun run dev:raw` | `turbo run dev` across all workspaces (no orchestration). |
| `bun run build` | Build everything (`turbo run build`). |
| `bun run check` | Type-check everything (`tsc --noEmit` per workspace). |
| `bun run lint` | Lint everything. |
| `bun run test` | Run tests (`turbo run test`). |
| `bun run tracker:build` | Build the tag only. |
| `bun run tracker:generate-environments` | Regenerate per-platform environment code. |
| `bun run micro:up` / `micro:down` / `micro:logs` | Manage Snowplow Micro directly. |
| `bun run schemas:sync` | Refresh vendored Iglu schemas from the registry. |

To work on the **tag in isolation** (tag watch `:1235`, dev server `:3000`, test page `:1234`):

```bash
cd apps/tracker && bun run dev
```

## Tag parameters

The tag reads **all** of its configuration from the script URL's query string
([`get-context.ts`](packages/tracker-core/src/utils/get-context.ts)). The keys are typed as
`QueryStringParams` in [`packages/tracker-core/src/types.ts`](packages/tracker-core/src/types.ts). A page
can change any of them for one tag with [`window.overrides`](#windowoverrides).

The **Code** column links to the line that reads each param. If a later change has moved a line, search
the linked file for the param's name.

```html
<script src="https://tags.cnna.io/?appId=APP_ID_HERE&environment=CART_PLATFORM&test=true"></script>
```

### Core

| Param | Required | Default | Description | Code |
|---|---|---|---|---|
| `appId` | ✅ | — | Account/advertiser the events are attributed to, and the name of this tag's Snowplow tracker. Loading the tag sends a pageview. | [`get-context.ts:19`](packages/tracker-core/src/utils/get-context.ts#L19), [`apps/tracker/src/index.ts:53`](apps/tracker/src/index.ts#L53) |
| `mediajelAppId` | — | — | Legacy alias for `appId`, used when `appId` is missing. | [`get-context.ts:19`](packages/tracker-core/src/utils/get-context.ts#L19) |
| `environment` | — | `production` | The platform data source(s) that report orders and cart events ([values below](#environment-values)). Comma-separate for more than one, e.g. `jane,training`. Sent with each transaction as `cart`. An unknown value, `production` included, loads no data source (the page can still report orders through `window.trackTrans`). With `event=impression` it names the DSP instead ([Impressions](#impressions--dsp-macros)). | [`get-context.ts:21`](packages/tracker-core/src/utils/get-context.ts#L21), [`adapters/ecommerce.ts:23`](apps/tracker/src/adapters/ecommerce.ts#L23), [`v2/ecommerce.ts:27`](packages/tracker-core/src/snowplow/v2/ecommerce.ts#L27) |
| `event` | — | — | What the tag does besides the pageview: `transaction` (the same as leaving it out) loads the `environment` data sources; `impression` sends a DSP impression; `signup` sends a sign-up built from the tag's [sign-up params](#sign-up). | [`adapters/index.ts:42`](apps/tracker/src/adapters/index.ts#L42), [`v2/tracker.ts:17`](packages/tracker-core/src/snowplow/v2/tracker.ts#L17) |
| `test` | — | — | `test=true` routes events to the **test** collector (`MJ_STAGING_COLLECTOR_URL`; the staging collector) instead of production. Any non-empty value counts, `test=false` included. | [`get-context.ts:26`](packages/tracker-core/src/utils/get-context.ts#L26) |
| `version` | — | `1` | Snowplow tracker version: `1` loads Snowplow's `sp.js`; any other value (use `2`) loads `cnna.js`. | [`get-context.ts:20`](packages/tracker-core/src/utils/get-context.ts#L20), [`snowplow/tracker.ts:13`](packages/tracker-core/src/snowplow/tracker.ts#L13) |

#### `environment` values

Each value links to its data source;
[`adapters/ecommerce.ts`](apps/tracker/src/adapters/ecommerce.ts#L28) loads it:
[`bigcommerce`](packages/tracker-environments/src/environment-data-sources/bigcommerce.ts),
[`blaze`](packages/tracker-environments/src/environment-data-sources/blaze.ts),
[`buddi`](packages/tracker-environments/src/environment-data-sources/buddi.ts),
[`carrot`](packages/tracker-environments/src/environment-data-sources/carrot.ts),
[`dispense`](packages/tracker-environments/src/environment-data-sources/dispense.ts),
[`drupal`](packages/tracker-environments/src/environment-data-sources/drupal.ts),
[`dutchie`](packages/tracker-environments/src/environment-data-sources/dutchie.ts),
[`dutchie-iframe`](packages/tracker-environments/src/environment-data-sources/dutchie-iframe.ts),
[`dutchie-subdomain`](packages/tracker-environments/src/environment-data-sources/dutchie-subdomain.ts),
[`dutchieplus`](packages/tracker-environments/src/environment-data-sources/dutchie-plus.ts),
[`ecwid`](packages/tracker-environments/src/environment-data-sources/ecwid.ts),
[`evenue`](packages/tracker-environments/src/environment-data-sources/evenue.ts),
[`flowhub`](packages/tracker-environments/src/environment-data-sources/flowhub.ts),
[`foxy`](packages/tracker-environments/src/environment-data-sources/foxy.ts),
[`grassdoor`](packages/tracker-environments/src/environment-data-sources/grassdoor.ts),
[`greenrush`](packages/tracker-environments/src/environment-data-sources/greenrush.ts),
[`iqmetrix`](packages/tracker-environments/src/environment-data-sources/iqmetrix.ts),
[`jane`](packages/tracker-environments/src/environment-data-sources/jane.ts),
[`leafly`](packages/tracker-environments/src/environment-data-sources/leafly.ts),
[`lightspeed`](packages/tracker-environments/src/environment-data-sources/lightspeed.ts),
[`magento`](packages/tracker-environments/src/environment-data-sources/magento.ts),
[`meadow`](packages/tracker-environments/src/environment-data-sources/meadow.ts),
[`olla`](packages/tracker-environments/src/environment-data-sources/olla.ts),
[`posabit`](packages/tracker-environments/src/environment-data-sources/posabit.ts),
[`shopify`](packages/tracker-environments/src/environment-data-sources/shopify.ts),
[`square`](packages/tracker-environments/src/environment-data-sources/square.ts),
[`sticky-leaf`](packages/tracker-environments/src/environment-data-sources/sticky-leaf.ts),
[`sweed`](packages/tracker-environments/src/environment-data-sources/sweed.ts),
[`thirdparty`](packages/tracker-environments/src/environment-data-sources/thirdparty.ts),
[`ticketmaster`](packages/tracker-environments/src/environment-data-sources/ticketmaster.ts),
[`ticketure`](packages/tracker-environments/src/environment-data-sources/ticketure.ts),
[`tnew`](packages/tracker-environments/src/environment-data-sources/tnew.ts),
[`treez`](packages/tracker-environments/src/environment-data-sources/treez.ts),
[`tymber`](packages/tracker-environments/src/environment-data-sources/tymber.ts),
[`weave`](packages/tracker-environments/src/environment-data-sources/weave.ts),
[`webjoint`](packages/tracker-environments/src/environment-data-sources/webjoint.ts),
[`wefunder`](packages/tracker-environments/src/environment-data-sources/wefunder.ts),
[`wix`](packages/tracker-environments/src/environment-data-sources/wix.ts),
[`woocommerce`](packages/tracker-environments/src/environment-data-sources/woocommerce.ts),
[`yotpo`](packages/tracker-environments/src/environment-data-sources/yotpo.ts),
plus [`training`](packages/tracker-environments/src/environment-data-sources/training.ts) and
[`exercise`](packages/tracker-environments/src/environment-data-sources/exercise.ts) (used by the
training site).

### E-commerce

| Param | Required | Default | Description | Code |
|---|---|---|---|---|
| `retailId` | — | — | Retail location id, sent as the transaction's `affiliation` when the order has no `affiliateId` of its own (without either, `appId` is sent). Must persist from the first visit through checkout. | [`v1/ecommerce.ts:16`](packages/tracker-core/src/snowplow/v1/ecommerce.ts#L16), [`v2/ecommerce.ts:15`](packages/tracker-core/src/snowplow/v2/ecommerce.ts#L15) |

### Sign-up

With `event=signup`, the tag sends one `sign_up` event as it loads, built from these params of its own
(all optional): `uuid`, `firstName`, `lastName`, `gender`, `emailAddress`, `hashedEmailAddress`,
`address`, `city`, `state`, `phoneNumber`, `advertiser` and `test`
([`adapters/index.ts:50`](apps/tracker/src/adapters/index.ts#L50),
[`v1/tracker.ts:19`](packages/tracker-core/src/snowplow/v1/tracker.ts#L19),
[`v2/tracker.ts:19`](packages/tracker-core/src/snowplow/v2/tracker.ts#L19)). They travel in the script
URL, where anyone who views the page can read them; `hashedEmailAddress` keeps a plain email out of it.
A page can also report a sign-up itself with [`window.trackSignUp`](#runtime-window-api), which takes
the same fields.

### Plugins

Enable one or more plugins with a comma-separated `plugin` list, e.g. `plugin=googleAds,bingAds`.
`plugins=` is accepted as an alias of `plugin=`. Names are matched without regard to case, and unknown
names are ignored ([`parse-plugins.ts:9`](packages/tracker-core/src/utils/parse-plugins.ts#L9)). Each
plugin is its own chunk, downloaded only by a tag that names it
([`adapters/index.ts:29`](apps/tracker/src/adapters/index.ts#L29)).

**Google Ads** (`plugin=googleAds`):

| Param | Required | Description | Code |
|---|---|---|---|
| `conversionId` | ✅ | Google Ads conversion id, e.g. `AW-XXXXXXXXXX` (the `AW-` prefix is added if missing). | [`google-ads.ts:26`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L26), [`google-ads.ts:7`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L7) |
| `conversionLabel` | ✅ | Conversion label from the Google Ads "Conversions" tab. Without both, the plugin stays off. | [`google-ads.ts:29`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L29), [`google-ads.ts:53`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L53) |
| `crossDomainSites` | — | Comma-separated domains for cross-domain conversion tracking (Google's linker). [Click IDs](#google-ads-click-ids-rollout-list) use the same list for `decorateLinks=linker` and for the embedded frames they hand the click to. | [`google-ads.ts:13`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L13), [`carrier.ts:50`](packages/tracker-core/src/google-click-ids/carrier.ts#L50), [`google-click-ids/index.ts:116`](packages/tracker-core/src/google-click-ids/index.ts#L116) |

Each conversion takes its value, currency and transaction id from the order
([`google-ads.ts:52-57`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L52-L57)).

The plugin loads Google's tag (gtag.js) itself when the site doesn't already have one, and keeps a `gtag` function the
site already defined. It loads no gtag.js while Google consent mode denies `ad_storage`, and stays off entirely (no
Google tag, no conversion) for visitors with Global Privacy Control on.

**Bing Ads** (`plugin=bingAds`):

| Param | Required | Description | Code |
|---|---|---|---|
| `tagId` | ✅ | Bing Ads UET tag id, e.g. `11111111`. | [`bing-ads.ts:9`](packages/tracker-core/src/snowplow/extensions/bing-ads.ts#L9) |

### Google Ads click IDs (rollout list)

When one of our tags sees a Google Ads click ID in the page URL (`gclid`, `gbraid`, `wbraid`), it keeps it first-party
for Google's 90-day click window and carries it to every next route through to checkout, so the Google Ads conversion
fired at checkout is attributed to the ad click.

For now it runs only on the sites of our current paid search, display and SEO clients, listed in
[`packages/tracker-core/src/google-click-ids/allowed-sites.ts`](packages/tracker-core/src/google-click-ids/allowed-sites.ts)
(each site and its subdomains, and menus embedded in them); any other tag opts in with `clickIds=true`. The entry
script carries only that check: the rest is its own chunk, downloaded only where it runs.

- in the URL: kept in the address bar as a search parameter (`?gclid=…`) once the page has loaded and after every
  route change (SPA navigations and back/forward included, with the router's `history.state` left untouched), and
  added to same-site links when a visitor follows them (in-page `#anchor` links are never changed);
- across pages and subdomains: a `_mj_gcl` cookie on the site's root domain (plus localStorage), rewritten on every
  page, when the visitor returns to the tab and when a page comes back from the back-forward cache, so Safari's cap on
  cookies set by scripts keeps restarting while they browse;
- across domains: added to an outbound link at the moment a visitor follows or right-clicks it (`download` links,
  signed URLs and anything inside `[data-mj-no-decorate]` are left alone), to navigations the page starts from
  script: `window.open(…)` everywhere, and `location.href = …` / `location.assign()` / `location.replace()` where the
  browser has the Navigation API, and to a `<meta http-equiv="refresh">` redirect;
- into embedded menus/checkouts that run our tag in an iframe on this site, on a `crossDomainSites` host, or on
  Dutchie, Dispense or Sweed: handed over by `postMessage` (frames on other origins, such as ads or widgets, get
  nothing);
- to Google: Google's own click cookie (`_gcl_aw` for gclid, `_gcl_gb` for wbraid) is restored whenever it is missing,
  on every page and again right before the Google Ads plugin fires a conversion, so every Google tag on the site sees
  the click.

**Landing pages that send the visitor straight on** (a script redirect, a meta refresh, a button tapped as soon as it
shows) still pass the click along. The tag starts on it before it waits for anything else: it starts downloading the
click-ID chunk as soon as it runs and, when the page URL carries a click ID, holds any navigation to a web page the page
starts from script until the chunk has arrived (at most 2 seconds), then sends it on with the click added (`tel:`,
`mailto:` and app links go at once, unchanged). A meta refresh needs no
hold, because the chunk holds up the page's `load` event, where the refresh countdown starts. For this to work, put the
tag first in the landing page's `<head>`, as a plain `<script src="…">` (not `async`, `defer` or a tag manager), so it
runs before the page's own redirect. What it can't reach: a link tapped or a popup opened in the fraction of a second
before the chunk arrives, forms submitted with GET, and script navigations in browsers without the Navigation API. If
the chunk can't be downloaded, a held navigation goes ahead without the click; if it never answers, the hold lets go
after 2 seconds, but a meta refresh waits until the browser gives up on it.

This early part goes by the tag's own params and the `window.overrides` the page set before the tag. What a custom tag
sets (`enable`, `clickIds`, `decorateLinks`) applies once it has loaded: from then on nothing is held or carried if it
turns this off, but a redirect in the moment before can still carry the click. To keep it off on a site from the
first moment, use the tag param (`enable=false`, `clickIds=false` or `decorateLinks=false`).

Global Privacy Control turns it off (and clears `_mj_gcl`); Google consent mode denying `ad_storage` stops it from
reading, writing or sharing anything. Switches:

| Param | Effect | Code |
| --- | --- | --- |
| `clickIds=true` | Turn click-ID persistence on for a site that isn't in the rollout list | [`gate.ts:40`](packages/tracker-core/src/google-click-ids/gate.ts#L40) |
| `clickIds=false` | Turn click-ID persistence off for this tag (impression tags never run it) | [`gate.ts:39`](packages/tracker-core/src/google-click-ids/gate.ts#L39) |
| `carryInUrl=false` | Keep the click ID out of URLs on this site (address bar and same-site links) | [`carrier.ts:58`](packages/tracker-core/src/google-click-ids/carrier.ts#L58), [`google-click-ids/index.ts:193`](packages/tracker-core/src/google-click-ids/index.ts#L193) |
| `decorateLinks=false` | Never add click IDs to links, navigations the page starts from script or meta refresh redirects (and never hold a navigation) | [`carrier.ts:82`](packages/tracker-core/src/google-click-ids/carrier.ts#L82), [`google-click-ids/index.ts:192`](packages/tracker-core/src/google-click-ids/index.ts#L192), [`load.ts:42`](packages/tracker-core/src/google-click-ids/load.ts#L42) |
| `decorateLinks=linker` | Add click IDs to outbound links only for the `crossDomainSites` hosts | [`carrier.ts:59`](packages/tracker-core/src/google-click-ids/carrier.ts#L59) |
| `seedGoogleCookie=false` | Never write Google's `_gcl_*` cookies | [`google-click-ids/index.ts:178`](packages/tracker-core/src/google-click-ids/index.ts#L178) |

### Impressions / DSP macros

The tag served to DSPs: with `event=impression`, `environment` names the DSP, `liquidm`, `simplifi` or
`mantis` ([`adapters/impressions.ts:15`](apps/tracker/src/adapters/impressions.ts#L15)), and the tag
sends one `ad_impression` event filled from that DSP's macros. All are optional; a macro left out is
sent as `N/A` ([`impression-payloads.ts:26`](packages/tracker-core/src/snowplow/impression-payloads.ts#L26)).
Mantis sends only `insertionOrder`, `lineItemId`, `creativeId`, `publisherId`, `publisherName` and
`clickId`, with no contexts
([`impression-payloads.ts:89`](packages/tracker-core/src/snowplow/impression-payloads.ts#L89)).

| Param | Sent as | Code |
|---|---|---|
| `advertiserId`, `advertiserName`, `insertionOrder`, `creativeId`, `publisherId`, `publisherName`, `siteId`, `siteName`, `appName`, `clickId` | The event field of the same name | [`impression-payloads.ts:29-45`](packages/tracker-core/src/snowplow/impression-payloads.ts#L29-L45) |
| `lineItemId` | `lineItemId`; `LiquidM_MAIN`, `Simplifi_MAIN` or `Mantis_Main` when left out | [`impression-payloads.ts:33`](packages/tracker-core/src/snowplow/impression-payloads.ts#L33) |
| `liquidmAppId` | `appId`: the publisher app's id, not the tag's `appId` | [`impression-payloads.ts:39`](packages/tracker-core/src/snowplow/impression-payloads.ts#L39) |
| `MAXMIND_CON_TYPE_NAME`, `MAXMIND_GEO_IDS`, `MAXMIND_ISP_ID` | `maxmindConnectionType`, `maxmindGeoIds`, `maxmindIspId` | [`impression-payloads.ts:42`](packages/tracker-core/src/snowplow/impression-payloads.ts#L42) |
| `GAID`, `GAID_MD5`, `GAID_SHA1`, `IDFA`, `IDFA_MD5`, `IDFA_SHA1` | The identities context (Simplifi also puts them in the event) | [`impression-payloads.ts:47-54`](packages/tracker-core/src/snowplow/impression-payloads.ts#L47-L54) |
| `DSPIDENTIFIER`, `DEVICEID` | The identities context | [`impression-payloads.ts:68`](packages/tracker-core/src/snowplow/impression-payloads.ts#L68) |

### Audience segments

Fire third-party audience beacons alongside tracking:

| Param | Description | Code |
|---|---|---|
| `segmentId` / `s1` | LiquidM segment id: loads LiquidM's segment script on every page. `segmentId` wins when both are set. | [`segments.ts:6`](packages/tracker-core/src/snowplow/extensions/segments.ts#L6), [`liquidm.ts:12`](packages/tracker-core/src/segment-builder/segments/liquidm.ts#L12) |
| `s2.pv` | Nexxen page-visitor beacon, fired on every page. | [`segments.ts:11`](packages/tracker-core/src/snowplow/extensions/segments.ts#L11), [`nexxen.ts:15`](packages/tracker-core/src/segment-builder/segments/nexxen.ts#L15) |
| `s2.tr` | Nexxen transaction beacon, fired with each order's id and total. | [`segments.ts:12`](packages/tracker-core/src/snowplow/extensions/segments.ts#L12), [`nexxen.ts:29`](packages/tracker-core/src/segment-builder/segments/nexxen.ts#L29) |
| `s2` | **Legacy**: used as `s2.pv` and `s2.tr` when they aren't set. | [`segments.ts:11-12`](packages/tracker-core/src/snowplow/extensions/segments.ts#L11-L12) |
| `s3.pv` | Dstillery site-visitor (NC) beacon, fired on every page. `00000` when it isn't set, unless the page sets `window.overrides`. | [`segments.ts:16`](packages/tracker-core/src/snowplow/extensions/segments.ts#L16), [`overrides.ts:10`](packages/tracker-core/src/utils/overrides.ts#L10), [`dstillery.ts:19`](packages/tracker-core/src/segment-builder/segments/dstillery.ts#L19) |
| `s3.tr` | Dstillery purchase (NC) beacon, fired with each order's id and total. `00000` when it isn't set, unless the page sets `window.overrides`. | [`segments.ts:17`](packages/tracker-core/src/snowplow/extensions/segments.ts#L17), [`overrides.ts:11`](packages/tracker-core/src/utils/overrides.ts#L11), [`dstillery.ts:36`](packages/tracker-core/src/segment-builder/segments/dstillery.ts#L36) |
| `s3` | **Legacy**: used as `s3.pv` and `s3.tr` when they aren't set. That happens only on a page that sets `window.overrides`; elsewhere the `00000` defaults apply. | [`segments.ts:16-17`](packages/tracker-core/src/snowplow/extensions/segments.ts#L16-L17) |

### Control & debugging

| Param | Default | Description | Code |
|---|---|---|---|
| `logs` | `true` | Console logging. Set `logs=false` to silence the tag (opt-out: logging is on unless disabled). Read as the tag starts, and again once `window.overrides` are applied. | [`logger.ts:47`](packages/tracker-core/src/logger.ts#L47), [`apps/tracker/src/index.ts:41`](apps/tracker/src/index.ts#L41) |
| `enable` | `true` | `enable=false` stops the tag before it creates its tracker: no events, beacons or click IDs. The custom tags for its site and `appId` still load first, since they may set `window.overrides`. | [`apps/tracker/src/index.ts:43`](apps/tracker/src/index.ts#L43), [`load.ts:39`](packages/tracker-core/src/google-click-ids/load.ts#L39) |
| `debug` | — | `debug=true`, with logging on, prints what the page's data sources carry (dataLayer pushes, XHR and fetch traffic, `postMessage`s) to the console. | [`apps/tracker/src/index.ts:54`](apps/tracker/src/index.ts#L54), [`datasource-logger.ts:6`](packages/tracker-core/src/utils/datasource-logger.ts#L6) |

### Accepted but not used

These keys are typed or read, but setting them in the query string changes nothing:

| Param | Why | Code |
|---|---|---|
| `sdkUrl` | Never passed to the tracker, only logged; the Snowplow SDK's URL is fixed for each `version`. | [`snowplow/tracker.ts:20`](packages/tracker-core/src/snowplow/tracker.ts#L20), [`v2/init.ts:7`](packages/tracker-core/src/snowplow/v2/init.ts#L7) |
| `value`, `currency`, `transactionId` | Typed for the Google Ads plugin, but each conversion takes them from the order. | [`google-ads.ts:52-57`](packages/tracker-core/src/snowplow/extensions/google-ads.ts#L52-L57) |
| `debugger` | Typed, read nowhere. | [`types.ts:105`](packages/tracker-core/src/types.ts#L105) |
| `collector`, `tag` | Overwritten: `collector` follows `test` (set another one with `window.overrides`), and `tag` becomes the script element's own HTML. | [`get-context.ts:26`](packages/tracker-core/src/utils/get-context.ts#L26), [`get-context.ts:28`](packages/tracker-core/src/utils/get-context.ts#L28) |

### `window.overrides`

`window.overrides` changes any param above for one tag, and is the only way to change its `collector`.
Define it **before** the tag loads, or set it from one of the tag's custom tags: the tag reads it as it
starts (for click IDs) and again once its custom tags have run
([`apps/tracker/src/index.ts:29`](apps/tracker/src/index.ts#L29),
[`apps/tracker/src/index.ts:35`](apps/tracker/src/index.ts#L35)). It takes three shapes
([`overrides.ts:23`](packages/tracker-core/src/utils/overrides.ts#L23)): an object keyed by `appId`
(below), an array of objects each matched by its `appId` or `tag` field, or one object for every tag
on the page. The collector itself defaults from the `MJ_PRODUCTION_COLLECTOR_URL` env var
(`MJ_STAGING_COLLECTOR_URL` for a tag loaded with `test`), both baked in at build time.

```html
<script>
  window.overrides = {
    "my-app-id": { collector: "//my-collector.example.com", logs: "false" },
  };
</script>
<script src="https://tags.cnna.io/?appId=my-app-id&environment=jane"></script>
```

### Examples

```html
<!-- Basic page-view tracking -->
<script src="https://tags.cnna.io/?appId=my-app-tag"></script>

<!-- E-commerce on a specific platform, against the staging collector -->
<script src="https://tags.cnna.io/?appId=greenleaf&environment=jane&test=true"></script>

<!-- Multiple environments -->
<script src="https://tags.cnna.io/?appId=greenleaf&environment=jane,training"></script>

<!-- Google + Bing Ads in one tag -->
<script src="https://tags.cnna.io/?appId=my-app&plugin=googleAds,bingAds&conversionId=AW-10963714894&conversionLabel=LABEL&tagId=187009645&environment=shopify"></script>

<!-- Impressions tag for a DSP -->
<script src="https://tags.cnna.io/?appId=LiquidM&event=impression&environment=liquidm&advertiserId=CUSTOMER_ID&insertionOrder=CAMPAIGN_ID&creativeId=AD_NAME&publisherId=PUBLISHER_ID&clickId=CLICK_ID&GAID=GAID"></script>

<!-- Sign-up on a thank-you page -->
<script src="https://tags.cnna.io/?appId=my-app&event=signup&uuid=USER_ID&hashedEmailAddress=HASHED_EMAIL"></script>

<!-- Disable the tag without removing it -->
<script src="https://tags.cnna.io/?appId=my-app&enable=false"></script>
```

## Runtime `window.*` API

Once loaded, the tag attaches helpers for firing events from your own code
([`page-api.ts`](packages/tracker-core/src/snowplow/page-api.ts)):

| Function | Description |
|---|---|
| `window.trackTrans(transaction)` | Track an e-commerce transaction / purchase. |
| `window.trackSignUp(signup)` | Track a user sign-up. |
| `window.addToCart(item)` | Track an add-to-cart. |
| `window.removeFromCart(item)` | Track a remove-from-cart. |
| `window.tracker(command, ...args)` | Raw Snowplow API, e.g. `window.tracker("trackStructEvent", {...})`. |
| `window.mjApplyExtension(fn)` | Register a custom extension that wraps/intercepts tracker methods. |
| `window.parseRetailId(config)` | Detect and apply a retail id based on DOM elements present on the page. |

Payload shapes ([`types.ts`](packages/tracker-core/src/types.ts)):

```ts
// window.trackTrans
type TransactionEvent = {
  id: string; total: number; tax: number; shipping: number;
  city: string; state: string; country: string; currency: string;
  affiliateId?: string; userId?: string; discount?: number; couponCode?: string;
  alternativeTransactionIds?: string[];
  items: { sku: string; name: string; category: string; unitPrice: number; quantity: number; currency: string; orderId: string }[];
};

// window.addToCart / window.removeFromCart
type CartEvent = { sku: string; name: string; category: string; unitPrice: number; quantity: number; currency: string; userId?: string };

// window.trackSignUp
type SignupParams = { uuid: string; firstName?: string; lastName?: string; gender?: string; emailAddress?: string; hashedEmailAddress?: string; address?: string; city?: string; state?: string; phoneNumber?: string; advertiser?: string };
```

### More than one tag on a page

A page can carry several MediaJel tags, each with its own `appId`. Every tag owns one Snowplow
tracker, named after its `appId`, and sends each signal **once, under its own `appId`**:

- **What a tag sends by itself** (page view, activity pings, form and link tracking, the orders and
  cart events its data source finds, impressions) goes to that tag's tracker only. The tag names its
  tracker in every command it issues (`"trackPageView:<appId>"`,
  [`tracker-commands.ts`](packages/tracker-core/src/snowplow/tracker-commands.ts)); a command
  without a name runs on every tracker on the page, which is how one tag used to send through
  another's.
- **What the page reports** through `window.trackTrans`, `trackSignUp`, `addToCart` and
  `removeFromCart` is handed to every `appId` on the page, once each. Tags that share an `appId`
  share a tracker and get one report between them. `registerThirdPartyTags` tags fire once per
  report, not once per `appId`.
- **`window.tracker(...)` called by the page** is the raw Snowplow API and is unchanged: without a
  tracker name it still runs on every tracker. Add `:<appId>` to the command to reach one tag.

A page with a single tag behaves exactly as it did before.

## Privacy & compliance

The tag is **opt-out-first**: it reads the visitor's browser privacy signals and, if they have opted
out, does nothing at all. This section documents the mechanisms we implement and the regulations they
are designed to support.

> **Not legal advice.** These mechanisms *support* compliance; whether a given deployment is compliant
> also depends on how the embedding site is configured, what data it passes to the tag, and the
> contracts governing downstream use.

### Standards & signals honored

| Signal | Read from | Recognized by |
|---|---|---|
| **Global Privacy Control (GPC)** | `navigator.globalPrivacyControl === true` | The primary, legally-recognized opt-out signal under **California CCPA/CPRA**, the **Colorado Privacy Act (CPA)**, and the **Connecticut Data Privacy Act (CTDPA)**, and honored under other US state laws that recognize a universal opt-out mechanism (e.g. Texas TDPSA, Oregon OCPA, Montana MCDPA). |
| **Do Not Track (DNT)** | `navigator.doNotTrack` / `navigator.msDoNotTrack` / `window.doNotTrack` = `"1"` or `"yes"` | Legacy [W3C DNT](https://www.w3.org/TR/tracking-dnt/), honored as a courtesy fallback. |

GPC is the [Global Privacy Control](https://globalprivacycontrol.org/) spec. The tag reads these
signals **directly from the browser** — no consent banner, cookie, or per-site integration required —
and they are **not** overridable by query-string params.

### Layer 1 — edge opt-out gate (this tag)

`isUsPrivacyOptOut()` ([`privacy-opt-out.ts`](packages/tracker-core/src/utils/privacy-opt-out.ts))
runs at the very top of [`apps/tracker/src/index.ts`](apps/tracker/src/index.ts), right after the
script URL is parsed and **before any network or storage**. If any opt-out signal is present the tag
**hard-exits** — a true no-track:

- ❌ no Snowplow events (pageview, e-commerce, sign-up, impression)
- ❌ no cookies, `localStorage`, or `sessionStorage`
- ❌ no third-party audience beacons
- ❌ no custom-tag or app-ID tag loads

All four signals are covered by E2E tests in
[`privacy-opt-out.spec.cy.ts`](apps/tracker/cypress/e2e/privacy-opt-out.spec.cy.ts), which assert
zero collector requests **and** zero Snowplow cookies/`localStorage` on opt-out.

### Data posture (when **not** opted out)

The Snowplow tracker is created with a privacy-conscious configuration
([`snowplow/v1/init.ts`](packages/tracker-core/src/snowplow/v1/init.ts) /
[`v2/init.ts`](packages/tracker-core/src/snowplow/v2/init.ts)):

| Setting | Value | Why |
|---|---|---|
| `stateStorageStrategy` | `cookieAndLocalStorage` | First-party identity only; no third-party cookies. |
| `cookieSameSite` | `Lax` | Cookies are not sent on cross-site subrequests. |
| `cookieSecure` | `true` | Cookies only travel over HTTPS. |
| `respectDoNotTrack` | `true` | SDK-level DNT respect, as defense-in-depth behind the edge gate. |
| `eventMethod` | `post` | Events are POSTed to a first-party collector path (`/analytics/track`). |

**Storage used:** the Snowplow session/identity (first-party cookie + `localStorage`), a
de-duplication list in `localStorage` (keys `${appId}_<event>`), and a retail-id marker in
`sessionStorage`.

**Data categories:** page views (with Snowplow's standard browser context — user agent, screen,
referrer, locale), e-commerce transactions and cart items, optional sign-up identifiers, and — for
impression tags — DSP macros (advertiser/creative ids and mobile ad ids such as GAID/IDFA). The tag
collects only what the embedding site passes to it plus Snowplow's standard context.

**Form tracking:** form interactions are captured with **PII/sensitive fields excluded** — fields
whose `name`, `id`, or input `type` matches email, password, phone, payment, SSN, or similar are
filtered out and never recorded
([`form-pii-filter.ts`](packages/tracker-core/src/snowplow/form-pii-filter.ts)).

**Third-party audience beacons:** when audience segment ids are supplied (`s1` / `s2*` / `s3*`), the
tag also fires partner pixels — LiquidM, Nexxen, Dstillery
([`segment-builder`](packages/tracker-core/src/segment-builder)). The LiquidM beacon forwards
`gdpr` / `gdpr_consent` parameters. This is a US-opt-out model; the tag does **not** itself implement
GDPR consent management.

### Layer 2 — server-side opt-out (reactive removal)

Formal opt-out / deletion requests are honored downstream by the sibling **`mediajel-gql-service`**
(separate repository): a suppression-list ETL removes opted-out subjects from the analytics store.
Layer 1 (this tag) stops *new* collection at the edge; Layer 2 handles *removal* of already-collected
data.

### Hardening backlog

Tracked follow-ups (not yet implemented):

- **E-mail minimization** — prefer `hashedEmailAddress` over plaintext `emailAddress` in sign-up and
  transaction `userId`, so raw PII never reaches the collector.

## Deployment

CircleCI builds the tag with Parcel to `apps/tracker/dist/` and syncs it to S3 behind CloudFront:
`staging` deploys through the `STAGING` context, `main` through `PRODUCTION` (served at
`tags.cnna.io`). Both deploys wait for the `e2e-signals` job, which builds the tag and checks what
reaches a real Snowplow Micro.

The collectors are inlined into the bundle at build time, so each context must define them; the
build stops with an error naming any that is missing (`apps/tracker/scripts/build-env.mjs`). The
names are the ones the tag has always read, and both contexts define them, each with its own
values. `COLLECTOR_URL` and `TEST_COLLECTOR_URL` are not read.

| Variable | What the live tag (`PRODUCTION`) was built with |
|---|---|
| `MJ_PRODUCTION_COLLECTOR_URL` (every tag not loaded with `test`) | `//collector-azsx401.dmp.cnna.io` |
| `MJ_STAGING_COLLECTOR_URL` (tags loaded with `test`) | `//collector.dmp.mediajel.ninja` |
| `FRICTIONLESS_CUSTOMTAG_URL` (only warns if unset) | `https://test-custom-tags.cnna.io` |

A collector is written as a host, `//collector.example.com` or `collector.example.com`, with
nothing after it. **Never with `https://`:** tracker version 1, which is what a tag runs unless it
says `version=2`, puts the page's protocol in front of the collector itself, so it would post to
`https://https//…` and lose every event while version 2 tags kept working. The build refuses a
collector with a scheme, and the `e2e-signals` gate runs every spec on both versions.

`main` also uploads the generated environments file, which needs `AWS_ACCESS_KEY_ID_PROD`,
`AWS_SECRET_ACCESS_KEY_PROD` and `BUCKET_GENERATE_ENVIRONMENTS_PROD`, and takes its region from
`AWS_REGION_PROD` if set, otherwise `AWS_REGION` (which is what `PRODUCTION` defines).

## Tech stack

[Bun](https://bun.sh) · [Turborepo](https://turbo.build/repo) · [Parcel](https://parceljs.org) ·
[React 18](https://react.dev) (training site) · [Snowplow](https://snowplow.io) +
[Snowplow Micro](https://docs.snowplow.io/docs/testing-debugging/snowplow-micro/) ·
[Docker](https://www.docker.com) · TypeScript · ESLint.
