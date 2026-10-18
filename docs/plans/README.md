# Plans and roadmap

One place for what is planned, what is built and what comes next. Each plan has the same shape, so you can
read the header and the *Status* table and skip the rest unless you are working on that area.

## Plan status board

| Plan | Lane | Flag | Status | Next |
|---|---|---|---|---|
| [Generation pipeline](GENERATION_PIPELINE.md) | C | core | **Built**: image posts and short videos | Optional: paid image adapters, queue, Canva composer |
| [Short video pipeline](VIDEO_PIPELINE.md) | C | core | **Built** through phase 3a | Phase 3b: AI hero clip, editable output; verify Shotstack live |
| [Manual video editor](VIDEO_EDITOR.md) | C | `videoEditor` | **In progress**: chunks 1–4b done | Tips strip, memes, polish |
| [Onboarding and local-business focus](ONBOARDING.md) | A | core | **Built**, phases 0–3 mostly | Smart prefill, PWA and share, pilot with clinics |
| [Retention (WhatsApp follow-ups)](RETENTION.md) | D | `retention` | **Phase 0 built**, phase 1 foundation built | Run the Twilio adapter live; opt-in capture; phases 2–3 |

The **live trend pipeline** (Trends page, flag `trends`; merged from `feature/live-trend-pipeline`) is built
through its phases 0–9 and has no plan file: the design, flags and rollout runbook are in
[TREND_PIPELINE](../reference/TREND_PIPELINE.md) and the phase-0 audit in
[history/TREND_PIPELINE_AUDIT](../history/TREND_PIPELINE_AUDIT.md). Open: schedule `/api/cron/trend-weights`
in `vercel.json`, roll out ranking v2 through shadow mode, have a person review the golden-set labels, and wire
`approved` / `published` feedback from the publishing screens. The same branch brought the Business Co-worker,
Customers / Patients, Appointments, Stock & Margins and plans, described in
[ARCHITECTURE](../reference/ARCHITECTURE.md).

Publishing and the learning loop are built and off by default (`publishing`, `performance`) but have no plan
file of their own: the design is in [ARCHITECTURE](../reference/ARCHITECTURE.md) (*Publishing and the learning loop*)
and the open items are in the roadmap below.

## Conventions for a plan

- **Header table** first: Status, Lane, Flag, Updated, Related. Status is one of *Planned*, *In progress*,
  *Built* (add what is still open), or *Superseded* (link the replacement).
- Then, in this order: **Goal**, **Status** (a table of steps or phases), **Decisions** (with why), the design,
  **Risks**, **Open work**. Long step-by-step notes go last under *Implementation record*.
- A plan holds **intent, decisions and status**. How the finished code works belongs in
  [ARCHITECTURE](../reference/ARCHITECTURE.md); settings in [CONFIGURATION](../guides/CONFIGURATION.md);
  what is simulated or unproven in [LIMITATIONS](../reference/LIMITATIONS.md); what happened when in
  [BUILD_LOG](../history/BUILD_LOG.md). Link, don't copy.
- Update the plan's header and *Status* in the same PR that changes the work (the "docs travel with code"
  rule in [TEAM](../TEAM.md)). Move finished open items into the Status table; delete them from *Open work*.
- Use the roadmap below only for cross-plan priorities. A task that belongs to one plan lives in that plan.

## Roadmap

Moved here from the old *Limitations and roadmap* page; items that belong to one plan point to it.

### Next: finish the MVP output
- Server-side per-workspace AI secrets: built (Settings → AI provider). Remaining: apply migration
  `20261014100000_add_workspace_ai_secrets` and set `AI_SECRETS_KEY` on each deployment, plus per-key spend limits
  and an audit log (see [LIMITATIONS](../reference/LIMITATIONS.md)).
- Native-speaker review of the Hindi strings listed in `HI_NEEDS_NATIVE_REVIEW`
  (`src/lib/i18n/messages/hi.ts`) before customers see them.

### Milestone 1: publishing and real data for one account
- ✅ Publishing through an aggregator behind a provider interface, scheduling, per-post insights into `Post`.
- ✅ Direct Instagram (Graph API, images and Reels) and YouTube (Shorts, resumable upload) adapters with OAuth,
  token refresh and encrypted tokens behind the same interface (stubbed-`fetch` tests only).
- Verify the Ayrshare, Meta and YouTube adapters against real accounts (Reels/Shorts metrics, watch-time units);
  get Meta App Review and Google OAuth verification and audit; Facebook Pages through the Graph API.
- ✅ Daily account-level snapshots into `DailyMetric` (insights are only available for ~90 days, so backfill
  early): the insights cron upserts one row per workspace per UTC day through the provider interface
  (`fetchAccountInsights`, `src/lib/publish/snapshots.ts`), and
  `/api/cron/insights/sync?backfill=1[&days=N][&workspaceId=…]` backfills as far as the provider goes (never past
  90 days). `DailyMetric` has no platform column, so a row is the total across the workspace's platforms;
  per-platform rows need a schema change. The Ayrshare adapter only reports the account as it is now, is
  unverified against a live account, and so cannot backfill history.

### Milestone 2: learning loop
- ✅ Prediction stored with each publication and compared with the outcome; real posts feed account signals,
  Ideas and the AI context.
- ✅ Per-workspace predictor calibration from outcomes: recency-weighted, shrunk toward the editorial prior, off
  below 8 posts, exposed on `ScoreResult.calibration`, the AI context (`PREDICTOR CALIBRATION`) and
  `describeCalibration`. The Predict UI (branch `feature/predict`) can show it.
- Fit predictor factor weights per industry from outcomes across workspaces (keep the explainable factor
  output); feed "what worked" into the script stage prompt.

### Milestone 3: competitor and trend intelligence
- Competitor tracking via YouTube Data API and Instagram Business Discovery; scheduled refresh.
- Hashtag Search for competition scores; cross-workspace anonymised aggregates as Sitare's own trend index.
- Bring the two trend systems together: the cron fetcher (`src/lib/trends`, Content Ideas) and the per-business
  live trend pipeline (`src/lib/trend-intel`, Trends page) fetch some of the same feeds separately; share a
  source layer and cache before adding more sources ([TREND_PIPELINE](../reference/TREND_PIPELINE.md)).

### Milestone 4: richer creation
- An AI clip for one hero shot behind a video-generation abstraction ([VIDEO_PIPELINE](VIDEO_PIPELINE.md), phase 3b).
- Canva (or Creatomate) adapter for editable designs; more layouts, transitions and text animations.
- Manual video editor to completion ([VIDEO_EDITOR](VIDEO_EDITOR.md)).
- Merge the optional `feature/*` modules back into `main` as the MVP loop matures ([MVP_SCOPE](../MVP_SCOPE.md)).

### Local-business track
- Onboarding prefill from a voice note, a visiting-card photo or a website; PWA install and WhatsApp share;
  vision auto-tagging and consent flags on assets; pilot with 5–10 clinics ([ONBOARDING](ONBOARDING.md)).
- WhatsApp: live verification, opt-in capture, cost tracking, then broadcast and FAQ bot and a learning phase
  ([RETENTION](RETENTION.md)).

### Product polish
- Deleting posts, image-level before/after compare, streaming chat for the Strategist.
