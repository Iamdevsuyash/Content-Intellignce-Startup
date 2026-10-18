# Team structure: four people, one repo

How four people work on Sitare at the same time without stepping on each other. Read this before your first
PR. [CONTRIBUTING.md](../CONTRIBUTING.md) has the day-to-day checklist; this page explains the split.

## The idea

Split by **vertical slice of the product loop**, not by layer. Each person owns a lane end to end (database
model, backend library, API routes, UI, tests, docs), so almost every feature is built by one person
inside one lane. Frontend/backend splits make two people wait on each other for every feature; lanes don't.

```
Business Context ─→ Content Intelligence ─→ Generation ─→ Distribution & Learning
     Lane A               Lane B               Lane C              Lane D
        └────────────────── performance data feeds back into Lane B ──────────┘
```

| Lane | Owns | Product modules (CLAUDE.md) |
|---|---|---|
| **A. Business & Brand** | Who the business is, what it owns, how the app is entered | Business Profile, Asset System, onboarding, auth, i18n, settings, landing |
| **B. Content Intelligence** | What to post and why | Trend analysis, Content Ideas, scoring, plus the optional modules Trends, Predict, Competitors, Calendar, Strategist |
| **C. Generation** | Turning a topic into a branded image or video | Generation Orchestrator, pipeline stages, AI abstraction layer (LLM, image, video, TTS, STT), Quality Control, generator UI |
| **D. Distribution & Learning** | Getting it out and learning from it | Publishing, Analytics, insights sync, Retention (WhatsApp follow-ups), optional Dashboard and Analytics modules |

Who is on which lane is recorded in [`.github/CODEOWNERS`](../.github/CODEOWNERS). Lanes can be reassigned;
the directory boundaries below don't change.

## Ownership map

| Lane | Directories (under `src/` unless noted) | DB models (`prisma/schema/`) |
|---|---|---|
| **A** | `lib/{workspace,onboarding,verticals,compliance,i18n,auth,supabase,crypto,storage,assets,theme}`, `lib/ai/workspace-secrets.ts`, `components/{onboarding,settings,assets,landing,theme,layout}`, `app/{onboarding,login,auth,demo,page.tsx}`, `app/(app)/{settings,assets}`, `app/(app)/layout.tsx`, `app/api/assets`, `app/api/ai/{secrets,config}`, `middleware.ts` | `business.prisma`: Workspace, User, WorkspaceMembership, WorkspaceAiSecret, Asset |
| **B** | `lib/{trends,scoring}`, `lib/ai/services/{discover-trends,match-trends,analyze-*,predict-performance,generate-strategy,strategist-chat}.ts`, `components/ideas` (and future `trends`, `predict`, `competitors`, `calendar`, `strategist`), `app/(app)/ideas`, `app/api/ai/trends`, `app/api/cron/trends` | `intelligence.prisma`: Trend, TrendSignal, TrendObservation, Competitor, CompetitorPost, CalendarItem, ChatMessage |
| **C** | `lib/{pipeline,video,audio}`, `lib/ai/*` except the files named under A and B, `components/generator`, `app/(app)/generator`, `app/api/generations`, `app/api/ai/{generate,optimize}`, `scripts/` | `generation.prisma`: ContentGeneration |
| **D** | `lib/{publish,retention,whatsapp,analytics}`, `components/{retention,whatsapp,charts}`, `app/(app)/{retention,whatsapp}`, `app/api/{publish,social,retention,whatsapp}`, `app/api/cron/{insights,whatsapp}` | `distribution.prisma`: Post, SocialConnection, Publication, DailyMetric, RetentionContact, RetentionOutreach, WaAccount, WaContact, WaTemplate, WaCampaign, WaCampaignRecipient, WaAuditLog |

Tests live flat in `tests/` and are owned by the lane of the module they test (see CODEOWNERS for the list).
Docs: each lane owns its own page (`GENERATION_PIPELINE_PLAN.md`, `VIDEO_PIPELINE_PLAN.md` → C,
`RETENTION.md`, `DATA_SOURCES.md` → D, `ONBOARDING_PLAN.md` → A, `research/TREND_SOURCES.md` → B).

**Inside your lane you decide and merge after one review. Outside it, you ask or you pair.**

## Shared core: change with care

These files are touched by everyone, so they are where merge conflicts and accidental breakage come from.
Any lane may edit them, but the PR must be small, say why, and get a review from a lane lead other than the author.

| File or area | Rule |
|---|---|
| `src/lib/types.ts` | Add types in your lane's section, never reorder or reformat existing ones. |
| `src/lib/features.ts` | One flag per line with a comment line between (this is what keeps flag flips from conflicting). New in-progress work gets a flag here. |
| `src/lib/navigation.ts`, `src/lib/nav-keys.ts` | One line per page; add yours next to your lane's neighbours. |
| `src/lib/data/{repository,prisma-repository,static-repository}.ts` | Add methods at the end of your lane's block; don't refactor existing methods in a feature PR. |
| `src/lib/i18n/messages/{en,hi}.ts` | Add your namespace's keys in `en.ts` and `hi.ts` in the same PR (a test checks they match). Edit only your own namespace. |
| `src/components/{ui,shared}/` | Reuse before adding. Changing the look or API of an existing component is its own PR. |
| `prisma/migrations/` | See "Database" below. |
| `package.json`, `package-lock.json` | Say in the PR why a dependency is needed. Never commit a lockfile you regenerated from scratch. |
| `.github/`, `CLAUDE.md`, `docs/ARCHITECTURE.md` | Process and architecture changes need agreement from all four of you, in the PR. |

## Seams between lanes

Lanes talk through these entry points and nothing deeper. If you need something that isn't exported, ask the
owning lane to export it (a small PR from either side), don't reach into their internals.

| Seam | Provided by | Used by | Entry point |
|---|---|---|---|
| Business context | A | B, C, D | `loadWorkspaceContext` / `summarizeContext` in `lib/ai/context.ts`; `getRepository()` in `lib/data` |
| Brand assets | A | C | `lib/assets/service.ts` (`saveGeneratedAsset`, `readAssetBytes`) |
| Trend/idea → generation input | B | C | The idea and topic fields in `lib/types.ts`; the generator takes a topic, it never imports from `lib/trends` |
| Generation pipeline | C | B, D | `lib/pipeline/index.ts` (`runGeneration`, `createRegeneration`) and `/api/generations` |
| AI provider abstraction | C | everyone | `runAITask` / `runAIText` in `lib/ai/client.ts`; **no lane calls a provider SDK directly**, and the browser never calls a provider |
| Publishing | D | C (UI panel) | `publishPost`, `fetchPostInsights` in `lib/publish/index.ts` |
| Performance feedback | D | B | `lib/analytics` aggregates and the insights cron; B reads results, D never writes recommendations |

Feature flags (`src/lib/features.ts`) are how a lane ships unfinished work to `main` safely. Pages and links
to another lane's optional module must check the flag, as described in [MVP_SCOPE.md](MVP_SCOPE.md).

## Working agreement

1. **Trunk-based.** `main` is always deployable. Branch from `main`, merge back to `main`, squash-merge.
2. **Branch names:** `<lane>/<short-topic>`, e.g. `gen/scene-regeneration`, `intel/trend-dedup`,
   `biz/logo-upload`, `dist/instagram-reels`. Optional modules still live on `feature/<key>` branches
   as in [MVP_SCOPE.md](MVP_SCOPE.md).
3. **Short-lived and small.** Aim to merge within one to three days, under roughly 400 changed lines. If it
   is bigger, split it: first the schema/type and seam change, then the feature behind a flag.
4. **Rebase on `main` daily** (`git fetch && git rebase origin/main`) so conflicts stay small.
5. **A PR needs:** CI green (`npm run check` and `npm run build`), one approval from a CODEOWNER of every lane
   it touches, and the PR template filled in. Nobody merges their own PR without a review.
6. **Cross-lane change:** if your PR touches another lane's directory, tag that lane's owner in the PR. If
   the change is more than a few lines, talk first.
7. **Review within one working day.** A blocked reviewer is a blocked teammate. If you can't, say so and
   hand it to someone else.
8. **Tests and mocks.** New logic has a test in `tests/`, and every AI-backed feature has a deterministic mock so
   the app still runs offline (see CONTRIBUTING.md).
9. **Docs travel with code.** If behaviour, config or the API changed, update the matching file in `docs/`
   in the same PR.

### Weekly rhythm

- Monday, 20 min: each lane says what it will merge this week and what it needs from another lane.
- Anyone who finds a seam change is needed posts it before building on it.
- Friday: everyone rebases, `main` gets a deploy check.

## Database

Four people editing one database is the fastest way to break each other, so:

- **Each developer runs their own database.** Use `docker compose up -d db` for a local Postgres
  (`DATABASE_URL=postgresql://postgres:postgres@localhost:5432/sitare`, same for `DIRECT_URL`), or a personal Supabase project.
  Without `DATABASE_URL` the app runs in demo mode on an in-memory dataset.
  The shared Supabase project is for staging/production only.
- **The schema is split per lane** in `prisma/schema/`. You edit your lane's file. When you need a relation on
  `Workspace`, add the one back-relation line in `business.prisma` (a normal shared-core change).
- **Migrations are additive and reviewed.** Create one with `npm run db:migrate -- --name <what_changed>`
  on your own database. Commit the generated folder under `prisma/migrations/`. Never edit or delete a migration
  that is already on `main`. Prefer adding nullable columns and new tables over renames and drops.
- **Two PRs with migrations** both apply, because folders are timestamp-ordered. If both change the same table, the
  second to merge rebases and regenerates its migration.
- **Only one person applies migrations to the shared database** (`npm run db:deploy`), after the PR is merged.
  By default that is the Lane A owner.

## Environment and secrets

- `.env` is never committed; `.env.example` lists every variable. A new variable gets a line there and a row in
  [CONFIGURATION.md](CONFIGURATION.md) in the same PR.
- Each developer uses their own provider keys; free tiers are small (see `AI_RATE_LIMITS` in [CONFIGURATION.md](CONFIGURATION.md)),
  and four people on one key will exhaust it. Offline mock mode needs no keys.

## Working with an AI assistant

Everyone here codes with AI. Start every task by pasting the shared prompt in
[AI_KICKOFF_PROMPT.md](AI_KICKOFF_PROMPT.md); it makes the assistant read these rules, stay in your lane and plan
before it edits. You are still the author of the PR: read the diff before you commit.

## Onboarding a new developer in 30 minutes

1. `git clone`, `npm install`, `cp .env.example .env` (leave it empty for demo mode).
2. `npm run dev`, click **Try Demo**.
3. `npm run check`. It should pass before you touch anything.
4. Read, in order: `CLAUDE.md`, this page, `docs/ARCHITECTURE.md`, the doc for your lane. Start AI sessions with [AI_KICKOFF_PROMPT.md](AI_KICKOFF_PROMPT.md).
5. Take a small issue labelled for your lane (`good first issue`), branch `<lane>/<topic>`, open a PR.

## When ownership is unclear

If a change fits two lanes, the lane that owns the **data** it reads or writes owns it. If it still isn't
clear, the PR author asks in the PR and the four leads decide; whatever they decide gets added to the map above.
