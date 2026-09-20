# Sitare — Build Log

Chronological record of how the MVP was built, in the order prescribed by `Details.txt`.

| Step | Instruction | What was done |
|---|---|---|
| 0 | Research data sources | Reviewed Instagram Graph API insights (metric deprecations since v21, 90-day user-insight retention), YouTube Data v3 vs Analytics API (public vs private metrics, quota), Google Trends API status (gated alpha in 2026) and third-party alternatives. Findings and ingestion roadmap in `docs/DATA_SOURCES.md`. |
| 1 | Architecture & folder structure | Next.js 16 App Router + TypeScript scaffold; `src/lib` split into `types`, `demo`, `data`, `analytics`, `scoring`, `ai`; `(app)` route group for the product shell; `api/ai/*` route handlers. See `docs/ARCHITECTURE.md`. |
| 2 | Database schema | `prisma/schema.prisma` (Workspace, Post, DailyMetric, Trend, Competitor, CompetitorPost, CalendarItem, ChatMessage) on Prisma 7 with the `pg` driver adapter; `prisma.config.ts`; `prisma/seed.ts` reuses the demo generator. Repository interface with static and Prisma implementations. |
| 3 | Design system | Tailwind v4 tokens in `globals.css`: dark-first palette with purple/blue primary, semantic success/warning/info, 5 chart colours, sidebar tokens, light theme kept for the toggle. shadcn/ui (radix, nova preset) components; shared `StatCard`, `ScoreRing`, badges, `SectionCard`, `EmptyState`, `PostThumb`, `ChartTooltip`, `Sparkline`. |
| 4 | Dashboard layout & sidebar | `AppShell` (collapsible sidebar persisted in localStorage, mobile sheet), `Topbar` (demo badge, ⌘K command palette, Ask Strategist CTA, account menu), navigation config with the 10 required entries. |
| 5 | Demo data | Deterministic generator (`src/lib/demo/seed.ts`): SmileCare Dental Clinic, Varanasi — 50 posts, 183 days of metrics, 12 trends, 5 competitors, populated calendar. `/demo` route sets the demo cookie (no login). |
| 6–13 | Dashboard, Analytics, Trends, Generator, Predictor, Competitors, Calendar, Strategist | Built as server pages passing serialisable data to client components; AI features call `api/ai/*`. Landing page, Content Ideas and Settings added as required by the sidebar/landing spec. |
| — | AI architecture | Provider-agnostic layer: `AIProvider` interface with Anthropic / OpenAI / Gemini fetch adapters, key pool with rotation and cooldown, per-request overrides from Settings, Zod-validated JSON, deterministic mock fallback for every service. Services: `analyzeContent`, `analyzePost`, `discoverTrends`, `generateContentIdeas`, `predictPerformance`, `analyzeCompetitors`, `generateContentStrategy`, `optimizeContent`, `strategistChat`. |
| — | Prediction logic | `computePerformanceScore()` — 7 weighted factors, 0–100, explainable output with suggestions, expected reach range, engagement estimate, virality probability. Personalised by account category/format lift and best posting hours. |
| — | Verification | `tsc`, ESLint and a 27-test small-sample suite (`npm run check`). Details and what was intentionally not run in `docs/TESTING.md`. |

## Environment notes

- Node 24, npm 11, Next.js 16.3, React 19.2, Tailwind 4, Prisma 7.10, Recharts 3.10, Framer Motion 13, Zod 4.
- PostgreSQL 18 is installed and running locally on port 5432, but no credentials were available to this session; the app runs in Demo Mode without it.
- No LLM API keys were configured; all AI output in this session came from the deterministic mock provider. Keys can be supplied later via `.env` or *Settings → AI Provider* and rotated at any time.

## Conventions

- Pages are async server components; anything interactive or chart-based is a `"use client"` component receiving plain JSON props.
- Dates are `YYYY-MM-DD` strings and formatted with UTC to avoid hydration mismatches.
- Chart colours always reference CSS variables (`var(--chart-1)` …) so they follow the theme.
- Every AI response carries `meta` (`provider`, `model`, `mock`, `latencyMs`) and the UI shows it via `AIMetaBadge`, so it is always clear whether output is live or offline.
