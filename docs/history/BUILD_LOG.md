# Sitare — Build Log

Chronological record of how the product was built. Steps 0–13 follow `Details.txt` (the investor-demo build, 2026-09); the rows after them follow the MVP goal in `CLAUDE.md`.

| Step | Instruction | What was done |
|---|---|---|
| 0 | Research data sources | Reviewed Instagram Graph API insights (metric deprecations since v21, 90-day user-insight retention), YouTube Data v3 vs Analytics API (public vs private metrics, quota), Google Trends API status (gated alpha in 2026) and third-party alternatives. Findings and ingestion roadmap in `docs/research/DATA_SOURCES.md`. |
| 1 | Architecture & folder structure | Next.js 16 App Router + TypeScript scaffold; `src/lib` split into `types`, `demo`, `data`, `analytics`, `scoring`, `ai`; `(app)` route group for the product shell; `api/ai/*` route handlers. See `docs/reference/ARCHITECTURE.md`. |
| 2 | Database schema | `prisma/schema.prisma` (Workspace, Post, DailyMetric, Trend, Competitor, CompetitorPost, CalendarItem, ChatMessage) on Prisma 7 with the `pg` driver adapter; `prisma.config.ts`; `prisma/seed.ts` reuses the demo generator. Repository interface with static and Prisma implementations. |
| 3 | Design system | Tailwind v4 tokens in `globals.css`: dark-first palette with purple/blue primary, semantic success/warning/info, 5 chart colours, sidebar tokens, light theme kept for the toggle. shadcn/ui (radix, nova preset) components; shared `StatCard`, `ScoreRing`, badges, `SectionCard`, `EmptyState`, `PostThumb`, `ChartTooltip`, `Sparkline`. |
| 4 | Dashboard layout & sidebar | `AppShell` (collapsible sidebar persisted in localStorage, mobile sheet), `Topbar` (demo badge, ⌘K command palette, Ask Strategist CTA, account menu), navigation config with the 10 required entries. |
| 5 | Demo data | Deterministic generator (`src/lib/demo/seed.ts`): SmileCare Dental Clinic, Varanasi — 50 posts, 183 days of metrics, 12 trends, 5 competitors, populated calendar. `/demo` route sets the demo cookie (no login). |
| 6–13 | Dashboard, Analytics, Trends, Generator, Predictor, Competitors, Calendar, Strategist | Built as server pages passing serialisable data to client components; AI features call `api/ai/*`. Landing page, Content Ideas and Settings added as required by the sidebar/landing spec. |
| — | AI architecture | Provider-agnostic layer: `AIProvider` interface with Anthropic / OpenAI / Gemini fetch adapters, key pool with rotation and cooldown, per-request overrides from Settings, Zod-validated JSON, deterministic mock fallback for every service. Services: `analyzeContent`, `analyzePost`, `discoverTrends`, `generateContentIdeas`, `predictPerformance`, `analyzeCompetitors`, `generateContentStrategy`, `optimizeContent`, `strategistChat`. |
| — | Prediction logic | `computePerformanceScore()` — 7 weighted factors, 0–100, explainable output with suggestions, expected reach range, engagement estimate, virality probability. Personalised by account category/format lift and best posting hours. |
| — | Verification | `tsc`, ESLint and a 27-test small-sample suite (`npm run check`). Details and what was intentionally not run in `docs/guides/TESTING.md`. |
| 14 | Auth and workspaces (2026-09-20) | Supabase Auth (email + password), `User` / workspace membership tables with Owner / Member / Viewer roles, row-level security policies, onboarding, workspace switcher; demo mode becomes read-only. |
| 15 | Generation foundations (2026-10-05) | Brand profile on `Workspace`, `Asset` and `ContentGeneration` models, storage interface (Supabase / local) and asset upload, image-provider layer (Cloudflare FLUX.2 klein + mock), script, storyboard and asset-selection stages. See `docs/plans/GENERATION_PIPELINE.md`. |
| 16 | MVP scope split (2026-10-06) | Overview, Analytics, Trends, Predict, Competitors, Calendar and Strategist moved to `feature/*` branches behind `src/lib/features.ts`; `/generator` becomes the home. Pre-split code tagged `archive/pre-mvp-main`. See `docs/MVP_SCOPE.md`. |
| 17 | Image-post pipeline (2026-10-06) | Composer (`next/og` + `sharp`, three layouts), quality check routed back to the stage at fault, orchestrator with versioned regeneration, `/api/generations`, and the *Post or video* tab. |
| 18 | Trend fetcher (2026-10-07) | Google Trends RSS, GDELT and Calendarific ingested by Vercel Cron, scored, and matched to each workspace by one LLM call; *Live* badge on Content Ideas. |
| 19 | Image quality pass (2026-10-07) | Gemini thinking headroom, a JSON repair round, cleaner image prompts, vision review of generated backgrounds, 90 s provider timeout. |
| 20 | Short video phase 1 (2026-10-07) | 15–30 s 1080×1920 videos on the same stages: one scene per line with camera motion, closing brand card, provider-neutral `VideoTimeline` rendered by ffmpeg or Shotstack. See `docs/plans/VIDEO_PIPELINE.md`. |
| 21 | Provider fixes (2026-10-08) | GPT-5 / o-series requests (no temperature, reasoning effort), Claude 4.6+ without assistant prefill, Gemini 3.x prices and `modelVersion` pricing. |
| 22 | Short video phase 2 (2026-10-08) | Speech abstraction with Gemini TTS, a spoken line per scene, scenes timed to the voice, a levelled narration track in both renderers, WebVTT subtitles, voiceover QC. |
| 23 | AI quotas (2026-10-08) | Per-key, per-model request budgets (`quota.ts`), key rotation, 429 details respected, model chains with Flash-Lite for frequent tasks; TTS on the same budgets. 157 tests in 56 suites. |
| 24 | Video music, clips and frame review (2026-10-12) | Background music bed ducked under the voice, the business's own video clips as scenes (direct-to-storage upload, poster frame), one vision review of the composed frames. See `docs/plans/VIDEO_PIPELINE.md`. |
| 25 | Publishing (2026-10-12) | Provider layer behind an aggregator, publications with encrypted connections, the Publish panel and Settings connection, insights sync that feeds results back into recommendations. See `docs/reference/ARCHITECTURE.md`. |
| 26 | Onboarding, Hindi and clinic rules (2026-10-12 → 10-14) | Devanagari typesetting via sharp/Pango, the language model, vertical packs, NMC-based compliance warnings, the facts strip, the five-step onboarding flow, a Hindi/English interface; merged to `main` on 2026-10-14 with retention phase 0. See `docs/plans/ONBOARDING.md`. |
| 27 | Retention, direct publishing, workspace keys, more trend sources (2026-10-14) | WhatsApp Business API foundation (provider layer, send rules, webhook), Instagram and YouTube adapters, per-workspace encrypted AI keys, Google News / autocomplete / Reddit / YouTube trend sources with diagnostics, Hindi for retention, post, Ideas, Assets and landing. See `docs/plans/RETENTION.md`. |
| 28 | Video Studio (2026-10-14 → 10-17) | Manual editor behind `videoEditor`: `EditPlan` seam and render route, cutting tools, light and transitions, hook and follow-up cards, a 60 s limit. See `docs/plans/VIDEO_EDITOR.md`. |
| 29 | Docs restructure (2026-10-17) | `docs/` grouped into `guides/`, `reference/`, `plans/`, `research/` and `history/`; plans share one header and status format; roadmap consolidated in `docs/plans/README.md`; stale branch references fixed. |
| 30 | Local trends on `main` (2026-10-18 → 10-19) | `feature/live-trend-pipeline` merged with `main` on one engine: the hourly fetch and 6-hourly match, plus the branch's service area (PIN → city and state), festival calendar, weather, per-state Google Trends, broader safety and source health. Extra modules land flag-off. See `docs/plans/TRENDS.md`. |

## Environment notes

- Node 24, npm 11, Next.js 16.3, React 19.2, Tailwind 4, Prisma 7.10, Recharts 3.10, Framer Motion 13, Zod 4.
- PostgreSQL 18 is installed and running locally on port 5432, but no credentials were available to this session; the app runs in Demo Mode without it.
- In the original build session no LLM API keys were configured and all AI output came from the deterministic mock provider; later sessions ran live on Gemini and Cloudflare (see `docs/guides/TESTING.md`). Keys can be supplied later via `.env` or *Settings → AI Provider* and rotated at any time.

## Conventions

- Pages are async server components; anything interactive or chart-based is a `"use client"` component receiving plain JSON props.
- Dates are `YYYY-MM-DD` strings and formatted with UTC to avoid hydration mismatches.
- Chart colours always reference CSS variables (`var(--chart-1)` …) so they follow the theme.
- Every AI response carries `meta` (`provider`, `model`, `mock`, `latencyMs`) and the UI shows it via `AIMetaBadge`, so it is always clear whether output is live or offline.
