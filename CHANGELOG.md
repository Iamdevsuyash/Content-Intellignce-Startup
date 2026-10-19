# Changelog

## Unreleased — `feature/editor-memes` (2026-10-19)

- **Video Studio memes** (Memes tab, `GET /api/editor/memes`): famous Indian meme formats ranked for the business's industry, the owner's own words and what is hot on Indian meme pages this week (titles read from public Reddit feeds, cached per community, safety-filtered, shown with a link). Captions in English and Hindi are drawn by us in a white strip over the footage and placed on the finished video; no picture or text is copied from a post. `EDITOR_MEMES_SCRAPE_DISABLED=true` turns the scraping off. Live check: `npx tsx scripts/memes-live.ts`.

## Unreleased — `feature/live-trend-pipeline` merged with `main` (2026-10-18)

- One trend engine: `main`'s background fetcher (`src/lib/trends`) feeding Content Ideas stays, and takes from the branch its location model (PIN code → state, city, customer languages; `WorkspaceLocation`, set in onboarding and Settings), festival calendar (`LocalEvent`, `data/local-events`), daily source health (`SourceHealthDaily`) and the other improvements listed in `docs/reference/ARCHITECTURE.md`. The branch's on-demand scan, Trends page, ranking v2, learning loop and nightly weights job were not merged; they remain on `feature/live-trend-pipeline`.
- The Business Co-worker, Customers / Patients and portal, Appointments, Stock & Margins and plans are merged behind flags that are off (`coworker`, `customers`, `appointments`, `stock`, `plans`). Every workspace stays on the `starter` plan until billing exists.
- Hugging Face Space image provider; local email/password sign-in for development without Supabase (never on in production with Supabase configured).
- Merged with `main`'s docs layout and split Prisma schema: `CoworkerBrief` and the trend models in `prisma/schema/intelligence.prisma`; customers, assistant, stock and appointments in a new `prisma/schema/operations.prisma`; `Workspace.plan` in `business.prisma`.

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
