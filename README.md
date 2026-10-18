# Sitare — Content Intelligence

> **Know What Content Will Work Before You Post.**

Sitare is an AI-powered content intelligence and content creation platform for small and local businesses. It works out what a business should post, makes it in the business's own brand, and (on the roadmap) publishes it and learns from how it performs:

```
Business Context → Content Intelligence → Recommendation → Content Creation
→ Publishing → Performance → Learning → Better Recommendations
```

**Current goal (MVP):** take a **business profile + business assets + a content topic** and produce a **publishable, branded image post or 15–30 second short video**. Output quality matters more than the number of features.

---

## Current status (2026-10-09)

| Module on `main` | Status |
|---|---|
| **Business & brand profile** (`/onboarding`, `/settings`) | Done. Sign-up with Supabase Auth, onboarding creates the workspace; owners edit the profile, tone, language, fonts, colours, guidelines and logo |
| **Brand Assets** (`/assets`) | Done. Upload logos and real photos (PNG/JPEG/WebP, up to 8 MB) with type, description and tags; private Supabase Storage or local disk |
| **Content Ideas** (`/ideas`) | Done. Trend-backed and AI-recommended ideas; a background trend fetcher (Google Trends RSS, GDELT news, Calendarific holidays) adds **Live** trends matched to each business |
| **AI Generator** (`/generator`, home after sign-in) | **Image posts** (1080×1350) and **short videos** (15–30 s, 1080×1920) with a voiceover and WebVTT subtitles. Also the Reel script and Optimize tools |
| **Video Studio** (`/editor`) | In progress. Cut and polish the owner's own videos and photos (light, transitions, hook and follow-up cards) and export an MP4 on ffmpeg; tips strip, memes and polish still to build ([plan](docs/plans/VIDEO_EDITOR.md)) |

How a post or video is made: **script → storyboard → asset selection → image generation → composition → quality check**. The business's own photos are preferred; missing pictures are drawn by an image model and checked by a vision review; text is typeset by Sitare in the brand fonts (the image model never writes text); quality-check failures go back to the stage that caused them. Every change makes a new version, and a single scene's words can be changed without paying for new pictures.

**Done recently**
- Short video phase 2: narration per scene (Gemini TTS) mixed into the MP4, timed to the voice, plus downloadable subtitles.
- AI quotas: per-key, per-model request budgets (Gemini free-tier limits built in), rotation across keys, and model chains that fall back to other models when one runs out.
- Publishing and learning loop (on `main`, off for the MVP behind flags `publishing` and `performance`): publish or schedule finished posts through an aggregator provider (Ayrshare adapter, mock for demos), see each attempt in the generator, and a cron reads post numbers back so Content Ideas and the AI learn from the account's own results. Built and tested against stubs; not yet run against a live account.
- Business video clips as scenes: upload MP4/MOV/WebM straight to storage (up to 100 MB, 60 s), pick them in the generator, and they play (muted, cover-cropped to 9:16) as scene backgrounds.
- Vision review of composed frames (text over a face, awkward crops, hard-to-read text), shown as quality-check warnings.
- Per-brand narrator voice, and background music that ducks under the voice (ElevenLabs Music behind a provider layer, cached per tone).
- Provider fixes for GPT-5 / o-series and Claude 4.6+, and Gemini 3.x prices for cost tracking.

**Next**
- Prove publishing live: run the Ayrshare adapter against a real account and try the Publish panel in a browser; direct Instagram/YouTube adapters; calibrate the predictor from outcomes.

**Optional modules** — Patient Follow-ups, publishing and the performance sync are built on `main` but off for the MVP (flags `retention`, `publishing`, `performance` in `src/lib/features.ts`). Overview dashboard, Analytics, Predict Performance, Competitors, Content Calendar and AI Strategist are kept off `main`: each lives on its own `feature/*` branch behind a flag and merges back cleanly; see [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md).

**From `feature/live-trend-pipeline`** — the Trends page is on (`trends` flag) with **Live trends for your business**: a per-business trend scan (`src/lib/trend-intel`) that reads local search, news, weather/air and festival signals for the business's PIN code and city, filters unsafe topics, matches trends to the business and turns one into a branded post; it learns source weights from what owners use ([docs/reference/TREND_PIPELINE.md](docs/reference/TREND_PIPELINE.md)). This is separate from the background trend fetcher behind Content Ideas (`src/lib/trends`). The same branch adds the Business Co-worker (`/coworker`), Customers / Patients with a private portal and assistant (`/customers`, `/c/<token>`), Appointments, Stock & Margins and Starter / Growth / Pro plans (`/plan`), a Hugging Face image provider and a local sign-in for development without Supabase.

Verification: typecheck, lint and **656 tests in 185 suites** pass (`npm run check`), including real ffmpeg video renders; live runs on Gemini + Cloudflare FLUX.2 klein. Details in [docs/guides/TESTING.md](docs/guides/TESTING.md); known gaps in [docs/reference/LIMITATIONS.md](docs/reference/LIMITATIONS.md).

---

## Quick start

```bash
# Requirements: Node.js 20.9+ (tested on Node 24) and npm
npm install
npm run dev
```

Open http://localhost:3000 and click **Try Demo** to look around the seeded workspace (*SmileCare Dental Clinic, Varanasi*) with no database or keys. The demo is read-only.

To create posts and videos you need:

| What | Set |
|---|---|
| Sign-in and a database | `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase), then `npm run db:deploy` |
| A language model | `GEMINI_API_KEY` (free tier works), `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`; or paste a key in **Settings → AI Provider** |
| Real pictures | `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (Workers AI free tier); without them a placeholder gradient is used |
| Videos | `ffmpeg` on the server, or `VIDEO_RENDERER=shotstack` + `SHOTSTACK_API_KEY` |
| Voiceover | Nothing extra with a Gemini key; `TTS_PROVIDER=none` keeps videos silent |
| Background music | `MUSIC_API_KEY` (ElevenLabs); without it videos have no music |

Without a model key every AI step uses a deterministic offline mock, so the whole flow still runs. All variables: [docs/guides/CONFIGURATION.md](docs/guides/CONFIGURATION.md).

---

## Documentation

| Document | Read it when you want to… |
|---|---|
| [docs/README.md](docs/README.md) | Find your way around `docs/` (guides, reference, plans, research, history) |
| [docs/guides/GETTING_STARTED.md](docs/guides/GETTING_STARTED.md) | Install, run, and configure the project on a new machine |
| [docs/guides/USER_GUIDE.md](docs/guides/USER_GUIDE.md) | Use the product — a walkthrough of every page |
| [docs/guides/CONFIGURATION.md](docs/guides/CONFIGURATION.md) | Understand every environment variable, the AI provider system, rate limits and key rotation |
| [docs/guides/DEPLOYMENT.md](docs/guides/DEPLOYMENT.md) | Deploy to Vercel, Docker or a plain Node host |
| [docs/guides/DEVELOPER_GUIDE.md](docs/guides/DEVELOPER_GUIDE.md) | Extend the codebase — add a page, an AI service, a provider, a data source |
| [docs/guides/TESTING.md](docs/guides/TESTING.md) | Run the checks and see what has been verified |
| [docs/TEAM.md](docs/TEAM.md) | Work with four people in parallel: lanes, ownership, branching, database rules |
| [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md) | See what ships on `main` and how to merge optional modules back from their `feature/*` branches |
| [docs/reference/ARCHITECTURE.md](docs/reference/ARCHITECTURE.md) | Understand the layers, request flow and design decisions |
| [docs/reference/FEATURES.md](docs/reference/FEATURES.md) | See a route-by-route feature reference |
| [docs/reference/API.md](docs/reference/API.md) | Call the HTTP API (all routes with request/response examples) |
| [docs/reference/DATA_MODEL.md](docs/reference/DATA_MODEL.md) | Understand the domain types, Prisma schema and demo dataset |
| [docs/reference/LIMITATIONS.md](docs/reference/LIMITATIONS.md) | Know what is real, what is simulated, and what is unproven |
| [docs/reference/TREND_PIPELINE.md](docs/reference/TREND_PIPELINE.md) | Understand the live trend scrapers, ranking, safety filter and trend → post pipeline |
| [docs/plans/README.md](docs/plans/README.md) | See every plan's status and the roadmap (generation, video, editor, onboarding, retention) |
| [docs/research/](docs/research) | Read the research behind the tool, data-source and trend-source choices |
| [docs/history/BUILD_LOG.md](docs/history/BUILD_LOG.md) | See how the product was built, step by step |
| [docs/sales/](docs/sales) | Pitch, plans, feature status and demo script for clinics and businesses |
| [Details.txt](Details.txt) | Read the original product specification |

---

## Architecture in one picture

```
Frontend ──► Sitare backend (Next.js route handlers)
               └─► Generation orchestrator (src/lib/pipeline)   job row + after() + polling
                     ├─► AI abstraction layer (src/lib/ai)
                     │     ├─ LLM      Claude · OpenAI · Gemini · offline mock
                     │     ├─ Image    Cloudflare Workers AI (FLUX.2) · mock
                     │     └─ Speech   Gemini TTS
                     ├─► Composer (next/og + sharp)        brand fonts, colours, logo
                     ├─► Video renderer (src/lib/video)    ffmpeg · Shotstack
                     └─► Storage (src/lib/storage)         Supabase Storage · local disk
```

- **No vendor lock-in.** Every provider is a small `fetch` adapter behind an interface. The provider, model and key are resolved per request (Settings page → environment → offline mock), keys can be pooled and rotated, and every AI response reports which provider and model produced it.
- **Business context everywhere.** Prompts are built from the workspace's brand profile, assets and account data; nothing business-specific is hard-coded.
- **Sitare owns the intelligence.** Renderers and design tools (ffmpeg, Shotstack, later Canva) are infrastructure behind the same boundary.

Details: [docs/reference/ARCHITECTURE.md](docs/reference/ARCHITECTURE.md).

## Tech stack

Next.js 16 (App Router, React 19) · TypeScript · Tailwind CSS v4 · shadcn/ui · Framer Motion · Recharts · PostgreSQL + Prisma 7 · Supabase (Auth, Storage) · Zod · `next/og` + `sharp` · ffmpeg / Shotstack · Vercel Cron.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run check` | Typecheck + lint + tests (run before every commit) |
| `npm run typecheck`, `npm run lint`, `npm run test` | Individual checks |
| `npm run db:deploy` / `db:push` / `db:migrate` / `db:seed` / `db:studio` / `db:generate` | Prisma / PostgreSQL |
| `npm run trends:scan` / `trends:pipeline` / `trends:eval` / `trends:report` / `trends:weights` | Live trend pipeline: live scan, end to end to a post, golden-set evaluation, reliability report, nightly weights ([details](docs/reference/TREND_PIPELINE.md#commands)) |

## Project structure (short)

```
src/app            Routes: landing, /demo, /login, /onboarding, (app)/* product pages, api/*
src/components     ui (shadcn), layout, shared, and one folder per feature
src/lib/ai         LLM, image and speech abstractions, quotas, AI services
src/lib/pipeline   Generation stages, orchestrator, composer
src/lib/video      VideoTimeline renderers (ffmpeg, Shotstack), subtitles
src/lib/trends     Trend fetcher (cron): sources, ingestion, scoring, matching for Content Ideas
src/lib/trend-intel Live trend pipeline: per-business scans, ranking, safety, matching, learning loop
src/lib            also: auth, data repositories, storage, analytics, scoring, demo data
prisma             Schema, migrations, seed
tests              Unit and offline end-to-end tests (Node test runner)
docs               Documentation
```

Full tree and conventions: [docs/guides/DEVELOPER_GUIDE.md](docs/guides/DEVELOPER_GUIDE.md).

## License

No license file has been added yet. Add one before distributing the code publicly.
