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
- `image_generation` draws a background only for scenes no business photo could fill, at the template's image-slot size.
- `composition` (`src/lib/pipeline/compose/`) typesets the approved copy, the photo or background and the logo with `next/og` (Satori + Resvg) in one of three layouts (`full-bleed`, `split`, `framed`), in the brand fonts and colours; the image model never renders text. `sharp` normalises images (rotation, cover crop, WebP) and encodes the final JPEG. The post is saved as a `generated` Asset.
- `quality_check` combines measured checks (copy length, exact text, contrast, fit, size, logo, fonts, image source) with an LLM copy review. Each failure names the stage that owns it.
- The orchestrator (`src/lib/pipeline/orchestrator.ts`) runs the stages from the first unfinished one, persisting each stage record (output, provider, model, cost, latency, attempts) so the UI can show progress. QC failures go back to the responsible stage with the reviewer's instructions, at most twice; then the post is delivered with its report. Copy-only fixes re-typeset the same layout and image, so no second image is paid for.
- Regeneration creates a new version (`parentId`) that copies the finished stages before the restart stage; the source version is never modified.
- Execution uses a persisted job row + Next.js `after()` + client polling — no external queue while usage is small. Jobs that stop updating for 10 minutes are marked failed on the next read. Switching to a queue later only changes how `runGeneration` is started.

- Asset files sit behind a storage interface (`src/lib/storage/`: private Supabase Storage bucket, or the local filesystem in development). The browser never gets a storage URL directly; `/api/assets/[id]/file` checks workspace access first.

Status: the image-post pipeline is complete end to end (data model, storage and asset upload, all six stages, orchestrator, `/api/generations`, and the *Image post* tab in `/generator`). See `docs/GENERATION_PIPELINE_PLAN.md` for details and what comes next (video).
