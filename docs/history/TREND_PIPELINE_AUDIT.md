# Trend pipeline audit (Phase 0)

> **Historical record.** Written on `feature/live-trend-pipeline` before it was merged with `main` (2026-10-18).
> File paths and names are as they were then: the per-source observation table called `TrendObservation` here
> is now `SourceObservation`, the schema lives in `prisma/schema/intelligence.prisma`, and the current design is
> in [reference/TREND_PIPELINE.md](../reference/TREND_PIPELINE.md).

Branch `feature/live-trend-pipeline`. Read-only audit of `src/lib/trend-intel/*`, `src/lib/pipeline/trend.ts`,
`src/app/api/trends/{scan,generate}/route.ts`, `docs/reference/TREND_PIPELINE.md`, the data layer and the tests.
No code was changed in this phase.

## 1. Current data flow

```
POST /api/trends/scan  (app/api/trends/scan/route.ts)
  ├─ running scan, same location      → 202 + that scan
  ├─ ready scan < 15 min, !force      → 200 + that scan
  └─ else startTrendScan → TrendScan{status:"running"} → 202, then after(() => runTrendScan)
runTrendScan (service.ts)             AbortSignal.timeout(STALE_SCAN_MS - 30s = 210s)
  └─ scanTrends
       resolveLocation(free text)     Open-Meteo geocoding (7d cache) + static city/state tables
       buildTrendQuery                services(2) + industry searchTerms → keywords(≤4), seed tags, subreddits
       collectSignals                 10 sources via Promise.all, 30s budget each, errors → SourceReport
       rankSignals                    cluster (token Jaccard) → momentum → ×source ×locality ×recency + corroboration; safety regex; relevance
       selectCandidates               safe only, 0.55*score+0.45*relevance, ≤6/source, 30 total
       matchTrendsToBusiness          runAITask("trends.match") or deterministic playbook; keys T1…
  └─ repo.updateTrendScan(ready|failed)  content = TrendScanContent (JSON)
GET  /api/trends/scan                 latest scan; failIfStaleScan marks "running" > 4 min as failed
POST /api/trends/generate             rebuilds trend from stored scan → createGenerationJob → after(runGeneration)
```

## 2. Facts that shape the plan

| Topic | Finding |
|---|---|
| ORM / migrations | Prisma 6 (`prisma/schema.prisma`, SQL migrations under `prisma/migrations`, each with hand-written RLS policy). `TrendScan` is a plain table: `status, location, content Json, provider, error`. |
| Repository | Two implementations behind `Repository` (`data/repository.ts`): `PrismaRepository` (when `DATABASE_URL` works) and `StaticRepository` (in-memory demo, default locally and in tests). **Every new table needs both.** |
| Test runner | `node:test` through `tsx` (`npm test` = `tsx --conditions=react-server --test tests/*.test.ts`). No vitest. **Keep node:test** instead of adding vitest. |
| Package manager | npm (`package-lock.json`, CI uses `npm ci`). The prompt's `pnpm trends:report` becomes `npm run trends:report`. |
| CI | `.github/workflows/ci.yml` runs `npm run check` (typecheck, lint, test) then build. Golden eval can run inside `npm test`. |
| HTTP cache | `http.ts`: `Map` on `globalThis.__sitareTrendCache`, TTL 30 min default, in-flight promise coalescing, per-host spacing in a second `globalThis` map. **Per process only.** |
| AI calls | `runAITask({task: string, schema, mock, messages})` in `ai/client.ts`. `task` is a free string (only `"trends.match"` exists for trends). Any provider failure silently falls back to `mock()` unless `AI_FALLBACK_TO_MOCK=false`. |
| `TrendSignal` | `types.ts`. `locality.level` is `city|region|country|global`; ids are kebab (`google-trends`, `x`, `youtube-shorts`, `local-conditions`…). |
| Weights | `SOURCE_WEIGHT` and `LOCALITY_WEIGHT` are module constants read directly inside `rank.ts`. |
| Safety | Seven regex rules in `rank.ts` (`UNSAFE`), applied to title + summaries + hashtags of the whole cluster. |
| Admin / roles | Only `OWNER|MEMBER|VIEWER` per workspace. No platform-admin concept; `/admin/trends/sources` has no gate to reuse. |
| Ownership files | `.github/CODEOWNERS` and `docs/TEAM.md` (referenced by `CLAUDE.md`) are not on this branch. Check them on `main` before touching shared core (`types.ts`, `data/`, migrations). |
| Dependencies | `node_modules` is not installed in this worktree; run `npm ci` before tests. |

## 3. Contradictions between the brief and the code (need your call)

1. **Test runner.** Brief says "add vitest if none exists". One exists (`node:test`). Plan: use it.
2. **Source ids.** Brief uses `google_trends_rss, x_scrape, instagram_scrape, open_meteo, youtube`. Code uses `google-trends, x, instagram, local-conditions, youtube-shorts`. Plan: keep the existing ids (they are persisted in stored scans and used by the UI) and map the registry to them.
3. **Instagram / Reddit / YouTube are not purely "scrape".** Instagram has an official Graph API route (token) before scraping; Reddit has an OAuth route before RSS; YouTube already has a Data API v3 route (`search.list`-style, `publishedAfter`, `regionCode`, `order=viewCount`) before the `ytInitialData` scrape. Plan: disable the *scraping* routes by default and keep official routes when credentials exist. Reddit stays off unless explicitly opted in (written approval warning), as asked.
4. **`rank.ts` is not pure today.** `rankSignals` does `opts.now ?? Date.now()`, and it imports `normaliseTitle` from `http.ts`, which will gain DB and cache code. Plan: make `now` required and move the text helpers (`normaliseTitle`, `hashId`, `signalId`, `extractHashtags`) to a new pure `text.ts` that `http.ts` re-exports.
5. **Level naming.** Brief's `geoLevel` is `locality|city|state|country|global`; code's `locality.level` is `city|region|country|global`. Plan: add `geoLevel` additively and keep `locality` as is (`region` ↔ `state`).
6. **`event` kind** does not exist in `SignalKind`; rank/cluster treat only `condition` as non-mergeable. Plan: add `event`, treat like `condition`.
7. **Safety regex produces false positives that matter for the festival work and for clinics:** `fire` (Holika/bonfire, fire safety), `party` (birthday/wedding party), `attack` ("heart attack" awareness for clinics), `religious`, `scam` (consumer awareness), `mp`, `bet`. The brief's allowlist covers festival names; the others need rule tightening, tested.
8. **Legacy docs vs brief.** `docs/reference/TREND_PIPELINE.md` says weather TTL 3 h and hashtag pages 12 h; the brief wants weather 60 min. State RSS (`geo=IN-UP`) is described as "the most local signal" but the code has no empty detection or fallback; the brief is right that it is unverified.
9. **Golden set (Phase 9).** ~200 labelled pairs cannot be honestly produced by me from nothing; labels I write will be circular for rank/match metrics. Plan: generate the fixtures and the metric script, mark labels `unreviewed`, and ask you or a domain person to review before trusting precision/nDCG. The safety false-negative rate check is still valid on a curated unsafe list.

## 4. Risks

| Risk | Detail | Mitigation |
|---|---|---|
| In-memory cache on serverless | Each instance has its own cache and host-spacing map, so businesses in one city on different instances all hit Google/YouTube; 429s likely at scale. | Phase 1 DB `SourceCache` with single-flight (advisory lock / claim row). Static repo keeps an in-memory fallback for demo/tests. |
| `after()` vs time budgets | Route `maxDuration = 300`; scan aborts at 210 s; stale reaper marks `running` failed at 240 s. Reaper (240 s) fires before `maxDuration` (300 s), and `updateTrendScan` is unconditional, so a slow scan can flip failed → ready. Per-source 30 s × retries + host gaps (Reddit 5 s) + DB cache + health writes + a second LLM call (safety) all add time. | Keep 210 s abort. Make `updateTrendScan` from `runTrendScan` refuse to overwrite a `failed` scan it did not start after the reaper fired, or accept ready-after-failed explicitly. Give the safety LLM call its own sub-budget (~20 s) and fail closed. |
| LLM fail-open by fallback | `runAITask` falls back to `mock()` on any error, so a "classify safety with LLM" task would silently use the mock. | Safety mock must be conservative (regex verdict; unsafe on low confidence); record `provider`/`mock` per classification. |
| Privacy (DPDP) | Reviewed all source files: no author handles or usernames are stored today. `imageCredit` holds publisher/subreddit/platform names only. | Add a test that no signal field matches handle patterns; observations store hashes and metrics only. |
| Scraping legality | X (trends24/getdaytrends), Instagram public web / best-hashtags, LinkedIn index, memes pages and YouTube `ytInitialData` rely on scraping third parties. | Phase 1 registry with `legalStatus` and env opt-in. |
| Shared-core edits | New tables touch `schema.prisma`, `data/repository.ts` (+ two implementations), `types.ts`. Four people work in parallel lanes. | Small commits, additive only, tables in one migration per phase. |

## 5. File-by-file change plan

| Phase | New | Modified |
|---|---|---|
| 1 Sources | `trend-intel/registry.ts`, `trend-intel/text.ts`, `trend-intel/source-cache.ts`, `trend-intel/health.ts`, migration `…_source_cache_health` | `types.ts` (additive fields), `http.ts` (DB cache + single-flight via cache port), `collect.ts` (registry, enable flags, health), `sources/youtube.ts` (API only), `.env.example`, `data/repository.ts`, `prisma-repository.ts`, `static-repository.ts` |
| 2 Calendar | `sources/calendar.ts`, `data/local-events/2026.json`, `scripts/seed-local-events.ts`, optional `scripts/import-calendarific.ts`, migration `LocalEvent` | `rank.ts` (event handling, safety allowlist), `match.ts` (solemn flag), `types.ts` |
| 3 Location | `data/india-pincodes.*`, `trend-intel/geo.ts` (pure fallback helper), migration `WorkspaceLocation`, onboarding + settings UI, Trends-page banner, backfill script | `location.ts`, `vocabulary.ts`, `sources/google.ts`, `sources/local-conditions.ts` |
| 4 Observation | migration (Observation, Cluster, Feedback, Reliability), `trend-intel/observe.ts` | `service.ts`, `app/api/trends/generate/route.ts`, `components/trends/*`, new `app/api/trends/feedback/route.ts`, `TrendScan` + `weightsVersion, weightsSnapshot, rankVersion` |
| 5 Rank v2 | `trend-intel/rank-v2.ts` (or v2 exports in `rank.ts`) | `rank.ts` (`now` required, weights as args), `service.ts` (shadow mode), `tests/trend-rank-v2.test.ts` |
| 6 Weights | `trend-intel/reliability.ts`, `app/api/cron/trend-weights/route.ts` | `service.ts` (read latest weightsVersion) |
| 7 Safety/match | `trend-intel/safety.ts` | `match.ts`, `playbook.ts`, `pipeline/trend.ts` |
| 8 Report | `app/admin/trends/sources/page.tsx`, `scripts/trends-report.ts` | `package.json` (`trends:report`), admin gate |
| 9 Eval | `tests/fixtures/golden-trends/*`, `scripts/trends-eval.ts` | `docs/reference/TREND_PIPELINE.md` |

Flags (env, all default to current behaviour except the legal source disables the brief asks for):
`TREND_SOURCES_ENABLED`, `TREND_RANK_V2`, `TREND_SHADOW_MODE`.

## 6. Order of work and checks

Each step: implement → add node:test cases → `npm run check` → small commit. The public contract of
`/api/trends/scan` (202, dedupe, 15 min cache, `force`, polling shape, 4 min stale) is not touched; scan JSON
gains additive fields only. Nothing publishes without human approval.

## 7. Outcome (after phases 1–9)

All nine phases were implemented as separate commits on `feature/live-trend-pipeline`; see
`docs/reference/TREND_PIPELINE.md` for the resulting architecture, flags and runbook. How the audit's points were resolved:

- Test runner: kept `node:test` (no vitest). Package manager: npm.
- Source ids: kept; the registry maps onto them. Only the scraping routes of Instagram, Reddit and YouTube were
  turned off; official routes stay when credentials exist.
- `rank.ts` is pure: `now` is required, helpers moved to `text.ts`, and a test fails if the file reads the clock,
  uses randomness or imports anything that does I/O.
- The safety regex was tightened for false positives (heart attack, bonfire, party, panic attack) and extended
  for misses the golden set exposed (health misinformation, steroids and other drugs, adult content,
  food-poisoning incidents). A model review (`TREND_SAFETY_LLM`) fails closed.
- Risks: the per-instance cache is now a shared database cache with a cross-instance lease. The stale-scan
  reaper (4 min) and `maxDuration` (300 s) are unchanged, as the brief required; a scan that finishes after it
  was marked failed still overwrites that row with `ready`. The 210-second abort is unchanged, and the new
  steps (cache, logging, optional safety review with a 20-second budget) fit inside it.
- Golden labels are an author's judgement and unreviewed (see the evaluation section of the main document).

Branch note: `main` has moved on since this branch was cut (the Prisma schema was split into
`prisma/schema/*.prisma`, and `main` has its own `lib/trends` fetcher, `vercel.json` crons and `lib/cron.ts`).
Merging means re-homing the new models into the split schema and moving the cron entry into `main`'s
`vercel.json`; `src/lib/cron.ts` here is a verbatim copy of `main`'s.

Merge outcome (2026-10-18): the trend-intel models, `CoworkerBrief` and `TrendScan` went into
`prisma/schema/intelligence.prisma`; customers, the assistant, stock and appointments into a new
`prisma/schema/operations.prisma`; `Workspace.plan` into `business.prisma`. This branch's observation model was
renamed `SourceObservation` because `main` already had a `TrendObservation` (TrendSignal observations). The
onboarding form was replaced by `main`'s wizard, whose contact step now seeds an unconfirmed
`WorkspaceLocation`. The nightly weights cron is not yet in `vercel.json`.
