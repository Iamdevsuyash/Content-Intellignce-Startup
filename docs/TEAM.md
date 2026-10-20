# Team working agreement: four people, one repo

How four people work on Sitare at the same time without stepping on each other. Read this before your first
PR. [CONTRIBUTING.md](../CONTRIBUTING.md) has the day-to-day checklist; this page explains the rules behind it.

Anyone can change any part of the code. Reviews are by any one of the four (see
[`.github/CODEOWNERS`](../.github/CODEOWNERS)); the author never reviews their own PR. Talk first when a change
is more than a few lines in code someone else is actively working on.

## Shared core: change with care

These files are touched by everyone, so they are where merge conflicts and accidental breakage come from.
The PR must be small, say why, and get a review from someone other than the author.

| File or area | Rule |
|---|---|
| `src/lib/types.ts` | Add types in the section for your area, never reorder or reformat existing ones. |
| `src/lib/features.ts` | One flag per line with a comment line between (this is what keeps flag flips from conflicting). New in-progress work gets a flag here. |
| `src/lib/navigation.ts`, `src/lib/nav-keys.ts` | One line per page, next to its neighbours. |
| `src/lib/data/{repository,prisma-repository,static-repository}.ts` | Add methods at the end of the related block; don't refactor existing methods in a feature PR. |
| `src/lib/i18n/messages/{en,hi}.ts` | Add your namespace's keys in `en.ts` and `hi.ts` in the same PR (a test checks they match). Edit only your own namespace. |
| `src/components/{ui,shared}/` | Reuse before adding. Changing the look or API of an existing component is its own PR. |
| `prisma/migrations/` | See "Database" below. |
| `package.json`, `package-lock.json` | Say in the PR why a dependency is needed. Never commit a lockfile you regenerated from scratch. |
| `.github/`, `CLAUDE.md`, `docs/reference/ARCHITECTURE.md` | Process and architecture changes need agreement from all four of you, in the PR. |

## Entry points between modules

Modules talk through these entry points and nothing deeper. If you need something that isn't exported, add the
export (a small PR) instead of reaching into internals.

| Connection | Entry point |
|---|---|
| Business context | `loadWorkspaceContext` / `summarizeContext` in `lib/ai/context.ts`; `getRepository()` in `lib/data` |
| Brand assets | `lib/assets/service.ts` (`saveGeneratedAsset`, `readAssetBytes`) |
| Trend/idea → generation input | The idea and topic fields in `lib/types.ts`; the generator takes a topic, it never imports from `lib/trends` |
| Generation pipeline | `lib/pipeline/index.ts` (`runGeneration`, `createRegeneration`) and `/api/generations` |
| AI provider abstraction | `runAITask` / `runAIText` in `lib/ai/client.ts`; **nothing calls a provider SDK directly**, and the browser never calls a provider |
| Post hashtags | `planPostHashtags` in `lib/hashtags/index.ts` (called by the pipeline's script stage; Instagram gets 5: business tag, a local tag, 3 scored) |
| Publishing | `publishPost`, `fetchPostInsights` in `lib/publish/index.ts` |
| Performance feedback | `lib/analytics` aggregates and the insights cron; recommendations read results, analytics never writes recommendations |

Feature flags (`src/lib/features.ts`) are how unfinished work ships to `main` safely. Pages and links to an
optional module must check the flag, as described in [MVP_SCOPE.md](MVP_SCOPE.md).

## Working agreement

1. **Trunk-based.** `main` is always deployable. Branch from `main`, merge back to `main`, squash-merge.
2. **Branch names:** `<short-topic>`, e.g. `scene-regeneration`, `trend-dedup`, `logo-upload`. Optional modules
   still live on `feature/<key>` branches as in [MVP_SCOPE.md](MVP_SCOPE.md).
3. **Short-lived and small.** Aim to merge within one to three days, under roughly 400 changed lines. If it
   is bigger, split it: first the schema/type and seam change, then the feature behind a flag.
4. **Rebase on `main` daily** (`git fetch && git rebase origin/main`) so conflicts stay small.
5. **A PR needs:** CI green (`npm run check` and `npm run build`), one approval, and the PR template filled in.
   Nobody merges their own PR without a review.
6. **Review within one working day.** A blocked reviewer is a blocked teammate. If you can't, say so and
   hand it to someone else.
7. **Tests and mocks.** New logic has a test in `tests/`, and every AI-backed feature has a deterministic mock so
   the app still runs offline (see CONTRIBUTING.md).
8. **Docs travel with code.** If behaviour, config or the API changed, update the matching file in `docs/`
   in the same PR.

### Weekly rhythm

- Monday, 20 min: everyone says what they will merge this week and what they need from someone else.
- Anyone who finds a shared-core change is needed posts it before building on it.
- Friday: everyone rebases, `main` gets a deploy check.

## Database

Four people editing one database is the fastest way to break each other, so:

- **Each developer runs their own database.** Use `docker compose up -d db` for a local Postgres
  (`DATABASE_URL=postgresql://postgres:postgres@localhost:5432/sitare`, same for `DIRECT_URL`), or a personal Supabase project.
  Without `DATABASE_URL` the app runs in demo mode on an in-memory dataset.
  The shared Supabase project is for staging/production only.
- **The schema is split by area** in `prisma/schema/` (`business`, `intelligence`, `generation`, `distribution`).
  Edit the file for the models you change. When you need a relation on `Workspace`, add the one back-relation
  line in `business.prisma` (a normal shared-core change).
- **Migrations are additive and reviewed.** Create one with `npm run db:migrate -- --name <what_changed>`
  on your own database. Commit the generated folder under `prisma/migrations/`. Never edit or delete a migration
  that is already on `main`. Prefer adding nullable columns and new tables over renames and drops.
- **Two PRs with migrations** both apply, because folders are timestamp-ordered. If both change the same table, the
  second to merge rebases and regenerates its migration.
- **Only one person applies migrations to the shared database** (`npm run db:deploy`), after the PR is merged.
  Agree who that is; by default it is whoever merged the migration.

## Environment and secrets

- `.env` is never committed; `.env.example` lists every variable. A new variable gets a line there and a row in
  [CONFIGURATION.md](guides/CONFIGURATION.md) in the same PR.
- Each developer uses their own provider keys; free tiers are small (see `AI_RATE_LIMITS` in [CONFIGURATION.md](guides/CONFIGURATION.md)),
  and four people on one key will exhaust it. Offline mock mode needs no keys.

## Working with an AI assistant

Everyone here codes with AI. Start every task by pasting the shared prompt in
[AI_KICKOFF_PROMPT.md](guides/AI_KICKOFF_PROMPT.md); it makes the assistant read these rules and plan before it
edits. You are still the author of the PR: read the diff before you commit.

## Onboarding a new developer in 30 minutes

1. `git clone`, `npm install`, `cp .env.example .env` (leave it empty for demo mode).
2. `npm run dev`, click **Try Demo**.
3. `npm run check`. It should pass before you touch anything.
4. Read, in order: `CLAUDE.md`, this page, `docs/reference/ARCHITECTURE.md`, and the plan for the area you will touch
   under `docs/plans/`. Start AI sessions with [AI_KICKOFF_PROMPT.md](guides/AI_KICKOFF_PROMPT.md).
5. Take a small issue (`good first issue`), branch `<topic>`, open a PR.
