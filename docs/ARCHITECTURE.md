# Sitare — Architecture

## Request flow

```
Browser ── page (RSC) ──► getRepository() ──► StaticRepository | PrismaRepository
   │                                              (demo dataset)      (PostgreSQL)
   │
   └── client component ──► /api/ai/<service> ──► withAI()
                               │                    ├─ loadWorkspaceContext()  (repository)
                               │                    ├─ overridesFromHeaders()  (Settings → headers)
                               │                    └─ service(ctx, input, overrides)
                               │                          └─ runAITask()
                               │                               ├─ resolveProviderConfig()  env / headers / key pool
                               │                               ├─ provider.complete()      anthropic | openai | gemini
                               │                               ├─ parseJsonWith(zodSchema)
                               │                               └─ mock() fallback (deterministic)
                               └── { data, meta: { provider, model, mock, latencyMs } }
```

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Domain types | `src/lib/types.ts` | Platform-agnostic entities and display metadata |
| Demo data | `src/lib/demo/seed.ts` | Deterministic dataset generator (seeded PRNG) |
| Data access | `src/lib/data/*` | `Repository` interface; static + Prisma implementations, chosen by `DATABASE_URL` |
| Analytics | `src/lib/analytics/aggregate.ts` | Pure functions: summary KPIs, time series, breakdowns, derived insights/actions |
| Scoring | `src/lib/scoring/performance-score.ts` | Explainable 0–100 heuristic with factor breakdown |
| AI | `src/lib/ai/*` | Provider abstraction, key rotation, JSON validation, 9 services with mock fallbacks |
| API | `src/app/api/*` | Zod-validated route handlers; `withAI()` wrapper |
| UI | `src/app/(app)/*`, `src/components/*` | Server pages → client components; shared design-system components |

## Key design decisions

- **Provider-agnostic AI.** No SDK lock-in: each provider is a ~60-line `fetch` adapter behind a common `AIProvider` interface. Model and key come from request headers, env, or a rotating key pool. Every service degrades to a deterministic mock so the product is always demoable.
- **Explainable prediction.** The score is a weighted sum of seven named factors, each with an explanation and suggestion. LLM output only *narrates* and proposes edits; it never decides the number.
- **Deterministic demo.** All demo data derives from fixed seeds and a fixed "today" (2026-09-03), so server and client render identical charts and screenshots are reproducible.
- **Repository boundary.** Pages never import Prisma directly. Swapping the demo dataset for PostgreSQL (or a live ingestion pipeline) is confined to `src/lib/data`.
- **Demo Mode.** `/demo` sets a cookie and lands on the dashboard; there is no auth in the MVP. The shell shows a "Demo mode" badge.

## Content generation pipeline

The first format is a branded 1080×1350 image post. See `docs/research/GENERATION_TOOLING.md` for the tool choices.

```
Generator UI ──POST──► create ContentGeneration (queued) ──► after(): run stages ──► update row per stage
     │                                                          script → storyboard → asset_selection
     └── poll GET status ◄──────────────────────────────────── → image_generation → composition → quality_check
```

- Business context comes from the workspace brand profile (`Workspace.brand`) plus the existing account summary.
- Stages live in `src/lib/pipeline/` as plain async functions returning schema-valid output plus provider metadata. `script` writes the copy (headline, supporting line, CTA, caption, hashtags, alt text); `storyboard` picks a layout template and plans the visual, while the on-image text is copied from the script in code so the typeset words are always the approved copy. `asset_selection` prefers the business's own uploads: rules filter by type and resolution and score the rest, the LLM chooses from a short list or decides to generate, and an asset the business picked is always used.
- Image providers sit behind an image-provider interface (`src/lib/ai/image/`), like the LLM providers. Implemented: Cloudflare Workers AI (FLUX.2 klein, free tier) and an offline mock. Gemini and OpenAI can be added as adapters without changing callers.
- `image_generation` draws a background only for scenes no business photo could fill, at the template's image-slot size. A vision-capable LLM reviews each drawn image (`stages/image-review.ts`) for stray or garbled lettering, malformed people or objects, and fit with the planned scene; a rejected image is redrawn with a corrected prompt, at most three times, and the best one is kept with its review.
- `composition` (`src/lib/pipeline/compose/`) typesets the approved copy, the photo or background and the logo with `next/og` (Satori + Resvg) in one of three layouts (`full-bleed`, `split`, `framed`), in the brand fonts and colours; the image model never renders text. `sharp` normalises images (rotation, cover crop, WebP) and encodes the final JPEG. The post is saved as a `generated` Asset.
- `quality_check` combines measured checks (copy length, exact text, contrast, fit, size, logo, fonts, image source, the image review's verdict) with an LLM copy review. Each failure names the stage that owns it.
- Structured LLM output (`runAITask`): JSON that fails its schema gets one repair round (the model sees the validation error) before the deterministic mock is used; free-prose fields are trimmed rather than rejected. LLM messages can carry images (`AIMessage.images`) in all three providers.
- The orchestrator (`src/lib/pipeline/orchestrator.ts`) runs the stages from the first unfinished one, persisting each stage record (output, provider, model, cost, latency, attempts) so the UI can show progress. QC failures go back to the responsible stage with the reviewer's instructions, at most twice; then the post is delivered with its report. Copy-only fixes re-typeset the same layout and image, so no second image is paid for.
- Regeneration creates a new version (`parentId`) that copies the finished stages before the restart stage; the source version is never modified.
- Execution uses a persisted job row + Next.js `after()` + client polling — no external queue while usage is small. Jobs that stop updating for 10 minutes are marked failed on the next read. Switching to a queue later only changes how `runGeneration` is started.

## Trend ingestion

A background trend fetcher feeds Content Ideas with what is trending now. Source research and limits: `docs/research/TREND_SOURCES.md`.

```
Vercel Cron, hourly   ─► GET /api/cron/trends/fetch ─► src/lib/trends/sources/* ─► normalise + dedupe ─► TrendSignal (+ TrendObservation)
Vercel Cron, 6-hourly ─► GET /api/cron/trends/match ─► per workspace: candidates ─► matchTrends (1 LLM call) ─► Trend rows, origin "live"
/ideas · discoverTrends · performance score ─► repo.listTrends (seeded + unexpired live trends)
```

- **Sources** (`src/lib/trends/sources/`) implement one `TrendSource` interface, like the AI providers: Google Trends "Trending Now" RSS (country, free, no key), GDELT DOC 2.0 (news for each industry Sitare's workspaces are in, outlets in the country, last 24 h) and Calendarific (national and state holidays for the next 60 days, weekly, only with `CALENDARIFIC_API_KEY`). A new source is a new file plus a line in `sources/index.ts`.
- **Regions** come from the workspaces: the country (`TRENDS_DEFAULT_COUNTRY`, default `IN`) plus the Indian state found in each workspace's location (`IN-UP`). Country-only sources skip state regions.
- **Ingestion** (`ingest.ts`) is global — signals are stored once and shared by all workspaces. Keys are normalised (lowercase, no punctuation or stopwords, sorted tokens) and near-duplicates from the same source and region (token Jaccard ≥ 0.8, last 7 days) update the existing row. Every fetch appends an observation. Each source runs in its own try/catch; a 429 stops that source for the run. Signals unseen for 14 days are pruned; upcoming calendar events are kept.
- **Scoring** (`score.ts`, pure) maps signals onto the existing Trend metrics: traffic on a log scale, a 24 h freshness half-life (topics from when they leave the Google feed, news from first seen), velocity = peak traffic in the last 6 h vs the previous 24 h average, and a ramp toward calendar events over the last 21 days. Competition has no measured source yet and uses a per-kind default. Labels and opportunity use the formulas in `src/lib/scoring/trend-metrics.ts` (shared with the demo seed).
- **Matching** (`match.ts`) picks up to 40 candidates per workspace (its regions, news from its own industry, at most 10 events, cross-source near-duplicates removed), drops obviously unsafe ones with a keyword prefilter (`safety.ts`), then makes one `matchTrends` call (`src/lib/ai/services/match-trends.ts`) that returns relevance, a brand-safety verdict and three ideas per candidate. Safe matches with relevance ≥ 50 become up to 12 live `Trend` rows, replacing the previous set. Topics and news expire after 72 h, events the day after they happen. With no AI provider the deterministic mock (vocabulary overlap) is used.
- Content Ideas needs no special handling: live trends are ordinary `Trend` rows, and their cards carry a *Live* badge.
- The cron routes require `Authorization: Bearer $CRON_SECRET` and do nothing in demo mode (no database).

- Asset files sit behind a storage interface (`src/lib/storage/`: private Supabase Storage bucket, or the local filesystem in development). The browser never gets a storage URL directly; `/api/assets/[id]/file` checks workspace access first.

Status: the image-post pipeline is complete end to end (data model, storage and asset upload, all six stages, orchestrator, `/api/generations`, and the *Image post* tab in `/generator`). See `docs/GENERATION_PIPELINE_PLAN.md` for details and what comes next (video).
