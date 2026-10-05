# Limitations and roadmap

An honest map of what is real, what is simulated, and what should come next. Useful when demoing to investors or planning the next milestone.

## What is real today

| Capability | Status |
|---|---|
| Full product UI (landing + 10 sections), responsive, dark-first | Real |
| Analytics computations (summaries, series, breakdowns, best times) | Real, computed from the dataset |
| Performance predictor with explainable factors | Real heuristic model; weights are editorial, not learned |
| Trend metrics and labels | Real formulas over seeded trend data |
| Provider-agnostic LLM layer with key rotation and validation | Real (Claude, OpenAI, Gemini adapters) |
| AI services with live LLM output | Real when a key is configured; validated by Zod with mock fallback |
| Calendar, competitor management, chat, settings interactions | Real, persisted in memory/localStorage (Demo) or PostgreSQL (when configured) |
| PostgreSQL schema, seed, repository | Real, type-checked; not exercised against a live database in the original build session |


| Branded image-post generation (copy → layout → photo/AI visual → brand composition → QC) | Real; mock providers without keys |
| Business Co-worker brief and chat | Real; curated playbooks offline, LLM + optional web search when configured |
| Customer/patient portal with tips, reminders, prescriptions and an assistant | Real; delivery by link + WhatsApp/SMS deep links |

## What is simulated

| Area | How it is simulated | Path to real |
|---|---|---|
| Account analytics | Deterministic generator with realistic multipliers | Instagram/Facebook Graph API + YouTube Analytics ingestion (see DATA_SOURCES.md) |
| Competitor profiles | Seeded for the five demo clinics; synthesised deterministically for user-added handles | YouTube Data API v3, Instagram Business Discovery, third-party trackers |
| Trends | Hand-curated list with computed metrics and synthetic 12-week curves | Hashtag Search, YouTube most-popular/search, Google Trends proxy, cross-workspace aggregates |
| AI output without a key | Deterministic, data-derived mock per service | Configure a provider; the mock remains as the fallback |
| Thumbnails | Colour + emoji tiles | Media URLs from platform APIs |
| Authentication / multi-tenant | None; one demo workspace, demo cookie | Auth provider + workspace membership |

## Known limitations

- **Single workspace.** All routes default to `ws_smilecare`. The repository layer is multi-workspace ready, but there is no workspace switching UI.
- **No auth.** Anyone with the URL can use the app and read the demo data.
- **Browser-held API keys.** Convenient for demos and rotation; not the right model for a multi-user product.
- **In-memory state in Demo Mode.** Calendar/competitor edits reset when the server restarts (localStorage mirrors them for the same browser).
- **Key-pool state is per process.** Fine for one instance; multi-instance deployments would need a shared cooldown store.
- **No streaming.** Chat responses arrive whole; a typing indicator covers the wait.
- **Predictor is heuristic.** Directionally right and explainable, but not trained on outcomes yet.
- **Not visually regression-tested.** Verification covered typecheck, lint, unit tests, a production build and a route-level smoke test, not screenshots.

- **Customer messaging is pull-based.** Customers see messages when they open their link; the business notifies them with a WhatsApp/SMS deep link from its own phone. Automatic push needs the WhatsApp Business (Cloud) API and approved templates.
- **Portal tokens are stored as-is** (like a share link) so the business can re-copy the link. Rotate a link if it was sent to the wrong person. Hashing tokens would mean links can be shown only once.
- **The portal rate limit is per process.** Multi-instance deployments need a shared store.
- **LLM token cost is not tracked per stage**; only image cost is counted in `ContentGeneration.costUsd`.
- **Prescriptions are delivered, not signed.** They are records of what the practitioner wrote; a digitally signed e-prescription (and ABDM integration) is a follow-up.

## Roadmap

### Milestone 1 — Real data for one account
- Meta OAuth (Instagram + Facebook Pages), daily insight snapshots into `DailyMetric`, media insights into `Post`.
- YouTube OAuth for Analytics API.
- Background ingestion worker + backfill policy (user insights are only available for ~90 days).

### Milestone 2 — Accounts and workspaces
- Authentication (e.g. Auth.js or Clerk), workspace membership, per-workspace AI secrets stored server-side.
- Workspace switcher in the sidebar; onboarding flow replacing "Try Demo".

### Milestone 3 — Competitor and trend intelligence
- Competitor tracking via YouTube Data API and Instagram Business Discovery; scheduled refresh.
- Hashtag Search for competition scores; Google Trends proxy for topic momentum; seasonal calendar for India (festivals, wedding season, awareness months).
- Cross-workspace anonymised aggregates as Sitare's proprietary trend index.

### Milestone 4 — Learning predictor
- Log every prediction alongside the eventual post outcome.
- Fit factor weights per industry from outcomes; keep the explainable factor output.
- Hook classifier trained on 3-second retention.

### Milestone 5 — Publishing
- Direct scheduling/publishing through the platform APIs from the calendar.
- Streaming chat and tool-use for the Strategist (e.g. "add these to my calendar").

### Product polish
- Light-theme pass, keyboard shortcuts across pages, CSV export from Analytics, PDF report from Overview, notifications for exploding trends.
