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
- Composition is done in-house with `next/og` (Satori + Resvg); the image model never renders text.
- Execution uses a persisted job row + Next.js `after()` + client polling — no external queue while usage is small. Switching to a queue later only changes how the pipeline is started.

- Asset files sit behind a storage interface (`src/lib/storage/`: private Supabase Storage bucket, or the local filesystem in development). The browser never gets a storage URL directly; `/api/assets/[id]/file` checks workspace access first.

Status: complete for image posts — composer (`compose/`), quality check with routed retries, orchestrator (`orchestrator.ts`), job API (`/api/generations`) and the Generator → Branded post tab. See GENERATION_PIPELINE_PLAN.md.

## Live trend pipeline

Scrapes what is trending near the business, filters it and turns a fit into a post. Details in
[TREND_PIPELINE.md](TREND_PIPELINE.md).

```
Trends page ──POST /api/trends/scan──► TrendScan (running) ──► after(): src/lib/trend-intel
     │                     sources (10, parallel, cached) → rank + safety → match (LLM or playbook)
     └── poll GET ◄──────── TrendScan (ready: reports, trends, matches)
"Create post" ──POST /api/trends/generate──► GenerationInput.trend ──► content generation pipeline
```

- One adapter per platform behind `TrendSource`; official APIs when keys exist, public pages otherwise. A failing source is a report row, never a failed scan.
- Matching uses `runAITask`, so it follows the configured LLM provider; the rules playbook covers the no-key case.
- The trend reaches the script and storyboard prompts; the image is always original (trend pictures are references).

## Business Co-worker

An assistant for the business owner (`src/lib/coworker/`), started when a business registers
(`createWorkspaceAction` → `after()` → `buildCoworkerBrief`) and shown at `/coworker`.

```
business profile + curated industry playbook + Sitare trends + web results (optional)
        └──► runAITask (provider-agnostic, playbook mock) ──► CoworkerBrief row ──► /coworker
```

- Web search sits behind `src/lib/web/search.ts` (Tavily or Brave, chosen by env); it never throws and the browser never calls it.
- `playbooks.ts` holds per-industry trends, pre-packed products to stock, competitive moves and customer-tip topics, so the co-worker is useful with no keys at all.
- Chat (`/api/coworker/chat`) adds the brief, account context and — for "latest/trend/price" questions — a web search, and returns the sources it used.

## Customer Assistant

Each business can talk to its own customers or patients (`src/lib/customers/`, `/customers`).

```
business ──send tip / reminder / note / prescription──► CustomerMessage ──► /c/<token> (private portal)
                                                                              │
customer ──question──► /api/portal/<token> ──► emergency rule? ──► assistant (grounded) ──► reply stored
```

- Consent is required to add a customer and to send messages; withdrawing it blocks sending; delete erases the customer and messages (DPDP Act 2023 / Rules 2025).
- Portal access is a random 32-character token per customer (rotatable). The portal view never includes the business's private notes. Pages are `noindex` with `no-referrer`.
- Prescriptions are structured (items, dose, frequency, duration, advice, follow-up) and require the doctor's name and registration number; only healthcare workspaces may send them.
- The assistant answers only from the business profile, the business's own rules and the messages this customer received. It restates prescriptions verbatim, never changes doses or suggests medicines, and emergency phrases are answered by a fixed 112/108 message without a model call. Portal chat is rate-limited per link.
- Delivery uses the portal link plus prefilled WhatsApp/SMS/email links from the business's own phone, so no messaging API is needed; a WhatsApp Business API sender can be added later behind `shareLinks`.
