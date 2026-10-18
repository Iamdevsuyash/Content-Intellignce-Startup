# Changelog

## Unreleased — live trend pipeline merged with `main` (2026-10-18)

- **Live trend pipeline phases 1–9** (`src/lib/trend-intel/`): source registry with legal status per source (scraping sources off by default, `TREND_SOURCES_ENABLED`), shared database source cache with single flight, source health; festival / local-event calendar source and festival-aware safety; hyper-local location model (PIN code → state, city, customer languages, per-source targets); observation and feedback logging and trend → post links; ranking v2 (baseline popularity, weighted RRF, exploration) with shadow mode; adaptive source weights from a nightly job (`/api/cron/trend-weights`); model safety review, matching v2, festival and meme templates, healthcare trend QC rule; reliability report (`/admin/trends/sources`, `npm run trends:report`); golden-set evaluation (`npm run trends:eval`). See `docs/reference/TREND_PIPELINE.md`.
- Merged with `main`'s docs layout, split Prisma schema and modules: trend-intel models, `CoworkerBrief` and `TrendScan` in `prisma/schema/intelligence.prisma`; customers, assistant, stock and appointments in a new `prisma/schema/operations.prisma`; `Workspace.plan` in `business.prisma`. The branch's per-source observation model is now `SourceObservation` (`main` already has `TrendObservation` for the trend fetcher).
- The Trends page is on (`trends` flag) with the live trends panel beside `main`'s trend discovery. Onboarding is `main`'s wizard; its contact step seeds an unconfirmed service area that the Trends page and Settings ask the owner to confirm. The branch's single-page onboarding form was removed.
- `tests/trend-sources.test.ts` from the branch is now `tests/trend-intel-sources.test.ts`; `main`'s file of that name stays with the trend fetcher.

## 0.5.0 — 2026-10-07

- **Live trend pipeline** (`src/lib/trend-intel/`, Trends → *Live trends for your business*): scrapers for Google Trends (country + state), local Google News, Google search demand, X (trends24/getdaytrends), YouTube Shorts, Instagram hashtags (Graph API → public → best-hashtags), Reddit (OAuth → RSS), memes (Reddit, imgflip, YouTube), LinkedIn (via Google News) and local weather/AQI. Polite shared HTTP cache, per-source health reports.
- Ranking with momentum, locality (city > state > country), recency and cross-platform corroboration; safety filter for tragedy, crime, politics, communal and adult topics.
- Business matching through the provider-agnostic LLM layer, with a rules playbook when no key is set; **Create post from this trend** runs the existing pipeline with the trend in the copy and art direction (`GenerationInput.trend`).
- Hugging Face Space image provider (FLUX.1-schnell; works without a key within a small quota); WebP → PNG for the composer.
- Local email/password sign-in for development without Supabase (`LOCAL_AUTH`).
- Migration `20261007120000_add_trend_scans` (with RLS). Live checks: `npm run trends:scan`, `npm run trends:pipeline`. 133 tests.
- Fixed: `useEffect` cleanups returning `scrollIntoView`'s Promise in newer Chrome (co-worker, customers, portal).

## 0.4.0 — 2026-10-06

- **Plans and segments:** Starter / Growth / Pro for clinics and businesses from one feature registry (`src/lib/plans.ts`), enforced in navigation, pages and APIs; `/plan` to compare and switch.
- **Stock & Margins** (Pharmacy Stock for clinics): true margin per wholesaler after schemes, discounts and credit; best supplier and monthly saving; Star / Keep / Low margin / Slow mover verdicts; reorder and expiry alerts; WhatsApp orders.
- **Appointments:** day list, one-tap WhatsApp reminders, no-show rate, follow-ups due.
- Demo mode: calendar, competitors and asset upload now work for demo visitors; fixed route handlers and pages using separate in-memory datasets.
- Sales docs: `docs/sales/CLINICS.md`, `docs/sales/BUSINESSES.md`. End-to-end demo check: `scripts/smoke-demo.mjs` (62 checks). 101 unit tests.

## 0.3.0 — 2026-10-05

- **Branded post generation, end to end:** `next/og` composer with three brand templates and brand fonts, deterministic + LLM quality check that routes failures back to the right stage, persisted generation jobs with regenerate-from-stage versions, `/api/generations`, and the Generator → Branded post tab.
- **Business Co-worker** (`/coworker`): built on registration — trends in the business's field, pre-packed products to stock, competitive moves, weekly plan, post and tip ideas; chat with cited web sources. Curated playbooks for ten industries; Tavily/Brave web search behind an abstraction.
- **Customers / Patients** (`/customers`): consented customer list, AI-drafted tips, reminders, notes and structured prescriptions, broadcast, assistant settings; private portal `/c/<token>` with a grounded assistant that restates prescriptions, never changes them, and escalates emergencies.
- Migration `20261005180000_add_coworker_and_customers` (with RLS). 90 tests.

## 0.1.0 — 2026-09-04

Initial MVP.

- Landing page with dashboard preview and Demo Mode entry.
- Product shell: collapsible sidebar, top bar, command palette, demo badge.
- Pages: Overview, Analytics, Content Ideas, Trends, Predict Performance, Competitors, Content Calendar, AI Generator, AI Strategist, Settings.
- Deterministic demo dataset: SmileCare Dental Clinic (Varanasi) — 50 posts, 183 days of metrics, 12 trends, 5 competitors, calendar.
- Explainable performance predictor (7 factors, 0–100).
- Provider-agnostic AI layer (Claude / OpenAI / Gemini / offline mock), per-request overrides, key pooling and rotation, Zod-validated outputs, nine AI services.
- PostgreSQL schema (Prisma 7) with seed and repository abstraction.
- HTTP API for AI services, calendar and competitors.
- Verification: typecheck, lint, 27 unit tests, production build, runtime smoke test.
- Documentation set under `docs/`.
