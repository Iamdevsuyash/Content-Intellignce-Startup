# Live Trend Pipeline — Architecture

Sitare reads what is getting attention **right now and near the business** (search, news, weather and
air, the festival calendar, and — when you opt in — X, Reddit, Instagram, YouTube and more), filters out
what a brand must not touch, picks the trends a specific business can credibly ride, and turns one into
a branded post through the existing generation pipeline. A person approves every post; nothing here
publishes.

It runs on the Trends page (`/trends`, *Live trends for your business*), which is on in this tree (`trends: true`
in `src/lib/features.ts`; see [MVP_SCOPE](../MVP_SCOPE.md)). It is **not** the cron trend fetcher in
`src/lib/trends` (*Trend ingestion* in [ARCHITECTURE](ARCHITECTURE.md)), which collects global
`TrendSignal` rows on a schedule and turns them into live `Trend` rows for Content Ideas. The two share no
tables: this pipeline scans on demand for one business and its service area and keeps its results in
`TrendScan` and the tables under *Data model* below.

```
Business + service area ──► location (PIN → state, city, languages, per-source targets)
                                   │
        enabled sources (registry, legal status, shared DB cache, health counters)
        google-trends · google-news · google-suggest · local-conditions · calendar · youtube(API) · [opt-in: x, reddit, instagram, memes, linkedin]
                                   │  TrendSignal[] (one shape, with geoLevel / geoKey / lang / sourceRank)
                                   ▼
                  observations logged (fresh fetches only, no handles)
                                   ▼
        rank v1 (default)  ─or─  rank v2 (baseline popularity · weighted RRF · locality · recency)
              + regex safety pre-block  ·  optional model safety review (fails closed)
                                   │  RankedTrend[]
                                   ▼
        match v1 (LLM or playbook)  ─or─  match v2 (sub-scores → fit in code · diversity · no repeats)
                                   │  TrendMatch[]
                                   ▼
        feedback: shown · dismissed · accepted · generated · approved · published
                                   │                        ▼
                                   │               nightly weights job → SourceReliability → v2 weights
                                   ▼
        GenerationInput.trend ──► script → storyboard → assets → image → composition → QC (+ healthcare trend rules)
```

Related: [ARCHITECTURE](ARCHITECTURE.md) · [TREND_PIPELINE_AUDIT](../history/TREND_PIPELINE_AUDIT.md) (the audit this upgrade started from) ·
[TREND_SCRAPING_STATUS](../research/TREND_SCRAPING_STATUS.md) (which sources still scrape) ·
[GENERATION_PIPELINE](../plans/GENERATION_PIPELINE.md) · [CONFIGURATION](../guides/CONFIGURATION.md) · [API](API.md) · [DATA_MODEL](DATA_MODEL.md)

## Feature flags

Everything new is off or equal to the old behaviour unless noted. The public contract of
`POST/GET /api/trends/scan` (202 + `after()` + polling, running-scan dedupe, 15-minute reuse, `force`,
4-minute stale marking) is unchanged; scan JSON only gained optional fields.

| Variable | Default | Effect |
|---|---|---|
| `TREND_SOURCES_ENABLED` | defaults below | Comma list: `reddit,x` adds, `-google-news` removes, `all` enables everything. |
| `TREND_RANK_V2` | `false` | Serve rank v2 **and** match v2. |
| `TREND_SHADOW_MODE` | `false` | Also compute the other ranking and store it in `content.shadow` (`overlapTop10` included). The served one is untouched. |
| `TREND_SAFETY_LLM` | `false` | Model safety review of the served ranking. Fails closed. |
| `TREND_THOMPSON` | `false` | v2 weights drawn from each source's posterior, seeded per scan. |
| `TREND_ADMIN_EMAILS` | none | Who may open `/admin/trends/sources` (without it: any signed-in user in development, nobody in production). |
| `CRON_SECRET` | none | Required by the nightly job route (it refuses without it); the same secret `main`'s trend-fetcher crons use. |
| `YOUTUBE_API_KEY` | none | Turns the YouTube source on (API only; page scraping was removed). |

**Sources on by default:** `google-trends`, `google-news`, `google-suggest`, `local-conditions`,
`calendar`, and `youtube-shorts` (only with the key). **Off by default (opt in with
`TREND_SOURCES_ENABLED`):** `reddit` (needs written approval from Reddit for commercial use), `x`,
`instagram`, `memes`, `linkedin` (all scrape pages or need a licence). Each gets a warning in the log when
opted in. A disabled source shows as `skipped` with the reason in the scan's source report.

## Where the code lives (`src/lib/trend-intel/`)

| Concern | File |
|---|---|
| Contracts | `types.ts` — `TrendSignal` (+ `geoLevel`, `geoKey`, `lang`, `sourceRank`), `RankedTrend`, `TrendMatch`, `TrendScanContent`, `WorkspaceLocation`, `SourceTargets` |
| Source registry | `registry.ts` — id, enabled, geo levels, TTL, prior weight, legal status; env parsing |
| Shared cache + single flight | `source-cache.ts`, `store.ts` (`SourceCache`; memory or Postgres) |
| Health counters | `health.ts` (`SourceHealthDaily`) |
| Polite HTTP | `http.ts` (per-host spacing, retry, in-process cache), pure text helpers in `text.ts` |
| Location | `location.ts`, `pincode.ts`, `regions.ts`, `workspace-location.ts`, `geo.ts` (`fetchWithFallback`, geo keys) |
| Sources | `sources/*.ts`, calendar data in `events.ts` + `data/local-events/*.json` |
| Ranking | `rank.ts` — **pure** (no clock: `now` is an argument; weights and baselines are arguments) |
| Safety | regex in `rank.ts`; model review in `safety.ts` |
| Matching | `match.ts` (v1 and v2), `playbook.ts` (no-LLM ideas, festival templates, meme layouts) |
| Learning | `observe.ts`, `learning-store.ts`, `feedback.ts`, `baselines.ts`, `reliability.ts` (pure), `weights.ts`, `weights-job.ts` |
| Orchestration | `service.ts` |
| Report and eval | `report.ts`, `eval.ts` |

## Sources

| Source | Captures | Route | Locality | Legal status | Cache TTL |
|---|---|---|---|---|---|
| google-trends | Searches spiking now, volume, news links | Public "Trending now" RSS: state feed (`geo=IN-MH`), falls back to country when the state feed has fewer than 3 items (sub-national support is unverified; the fallback is logged) | state / country | ok | 15 min |
| google-news | What is happening in the city | News RSS in English, the customers' regional language edition, and the locality | city | ok | 30 min |
| google-suggest | What locals type about the niche | Autocomplete for `<service> <locality or city>` in the customers' language, plus native-script spellings | city | ok | 24 h |
| local-conditions | Heat, cold, rain, UV, humidity, AQI, season | Open-Meteo (free, no key) | city | ok | 60 min |
| calendar | Festivals and local events | Bundled calendar (+ `LocalEvent` rows); no network | city / state / national | ok | per day |
| youtube-shorts | Niche videos by views | Data API `search.list` for `<service> <city>`, last 7 days, by view count, `regionCode` (`mostPopular` is music/film/gaming only, so it is not used) | country | downgraded (needs a key) | 6 h |
| reddit, x, instagram, memes, linkedin | as before | as before | — | approval-required / scrape-risk | 30 min – 12 h |

Every answer is cached in the database (`SourceCache`, keyed by source + geography + language + query
hash) with an in-process single flight and a cross-instance lease, so a city costs one fetch per source per
window across all instances. Database trouble never fails a source.

## Location

`Workspace.location` stays as free text. The confirmed service area is `WorkspaceLocation` (country,
state code like `IN-MH`, district, city and canonical city, locality, PIN, coordinates, customer
languages, service radius, metro cluster). Onboarding starts with the PIN (`/api/location/pincode`: offline
table first, then Open-Meteo for locality names), then city, languages (pre-selected from the state),
radius. In onboarding (`main`'s multi-step wizard) the contact step's PIN code and city seed an **unconfirmed**
`WorkspaceLocation` (`seedServiceArea` in `src/app/onboarding/actions.ts`; it never blocks onboarding and keeps
an area the owner already confirmed). The owner confirms it, with customer languages and radius, from the
Trends page banner ("Confirm your area") or Settings → *Service area* (`PUT /api/workspace/location`). Existing
workspaces get an unconfirmed row from `npm run trends:backfill-locations`.

`resolveWorkspaceGeo` returns the hierarchy `["IN", "IN-MH", "IN-MH:pune", "IN-MH:pune:411038"]` and
per-source targets (news editions and queries, trends feeds in fallback order, suggest language and
place, weather coordinates, city subreddit, X WOEID — the WOEID table is **unverified**).

**PIN data is prefix-level** (`data/india-pincodes.json`: 3-digit prefixes with a city and coordinates,
and the state from PIN ranges). It places most Indian PINs at state level and about 65 metro prefixes at
city level. For exact PINs and locality chips, download the official All India Pincode Directory CSV and run
`npm run trends:import-pincodes -- --csv <file>`.

## Ranking

### v1 (default, unchanged)

`score = momentum × sourceWeight × localityWeight × recency + corroboration`, clustering by token overlap.
Pinned by a golden regression test (`tests/trend-rank.test.ts`).

### v2

- **Popularity** `100·Φ(z)`, `z = (log10(raw+1) − median) / (1.4826·max(MAD, 0.05))`, against a per-source,
  per-geography baseline of the last 30 days of observations. A baseline needs `n ≥ 200`; the order of
  fallback is city → state → country → percentile within this scan.
- **Weighted reciprocal-rank fusion** `Σ_s w_s / (k + rank_s)` with `k = 60`; a source with no list
  (failed or empty) contributes nothing.
- **Final score** `100 · fused / fusedMax · locality · recency · (0.7 + 0.3·popularity/100)` with locality
  city 1.0 · state 0.9 · country 0.75 · global 0.55 and the 7-day fade. There is no per-platform bonus (RRF
  already rewards agreement).
- **Clustering**: token overlap by default; `clusterByEmbedding` (cosine ≥ 0.82 plus an entity guard that
  stops "Diwali 2025" merging with "Diwali 2026") exists behind a mode flag but **the repository has no
  embedding provider**, so it is not wired to anything yet.
- **Candidates**: safe only; `0.45·relevance + 0.35·score + 0.20·industry affinity`; at most 6 per source and
  30 in total; 4 slots reserved for the best items of the least-picked sources (seeded, reproducible).
- **Weights** are the static priors until the nightly job has data, and equal them exactly with none.

### Safety

1. **Regex pre-block** (always on): death and tragedy, crime, accidents, violence, politics, communal
   conflict, adult / gambling / drugs, health misinformation, food-poisoning incidents. Plain religion words
   are allowed only next to a known festival name; riots, demolition, caste and communal terms always block.
2. **Model review** (`TREND_SAFETY_LLM`): batches of 40 titles, labels `tragedy · crime · politics ·
   communal · adult · gambling · health_misinfo · celebration · safe` with a confidence. Unsafe on a bad label,
   on confidence below 0.7, on any failure or timeout (20 s). With no model configured the regex verdict
   stands. Weather and calendar items skip the model.
3. **Solemn occasions** (e.g. Pitru Paksha) pass safety but carry a "no promotional tone" flag into matching
   and the content prompts.

## Matching

`matchTrendsToBusiness` (v1) as before. **v2** asks the model for 1–5 sub-scores (relevance, local
connection, timeliness, brand safety, effort) and computes `fit = 100·(0.35R + 0.25L + 0.20T + 0.20S)/5 ·
(1 − 0.05·(effort−1))` in code; at most two matches per kind and at least one city-level trend when any is a
fit; clusters this workspace dismissed or posted in the last 14 days are not offered again; the prompt
carries the customers' languages and the solemn flag. Healthcare rules (no cure claims, fear, before/after,
medicine names or doses) apply in the prompt **and** as a QC rule on the finished post
(`healthcare_trend_claim`). Without a model the deterministic playbook answers, now with festival templates
and structure-only meme layouts (the picture is always original).

## Learning loop

`SourceObservation` (fresh fetches only, handles scrubbed), `TrendCluster` (what each workspace saw),
`TrendFeedback` (shown with position, dismissed, accepted, generated, approved, published; each row carries
the reciprocal-rank share of every source) and `TrendPostLink` (generation → trend → post). The nightly job
(`/api/cron/trend-weights`, `npm run trends:weights`) computes, per source and per scope (global, industry,
state, industry × state): health EWMA × freshness, corroboration, RBO self-consistency, lead-lag against
Google Trends, unique contribution, a Beta posterior of the reward rate with hierarchical priors (strength
20), and `weight = [λ + (1−λ)·(0.4+1.2R)·(0.95+0.1U)] · prior · health`, `λ = 50/(50+n)`, clamped to
[0.2, 1.5], changing at most ±20 % a day from the previous version (the prior on the first night).
Rewards: shown 0, dismissed 0, accepted 0.3, generated 0.6, approved or published 1.0, +0.5 for a published
post above the workspace's median engagement (cap 1.5). Scans read the latest version by the most specific
scope with at least 20 events. Versions are kept (`SourceReliability`) for the history chart.

## Reliability report

`/admin/trends/sources` and `npm run trends:report` show, per source and area: ok / empty / error / 429
rates, p50 / p95, item count against the 7-day median, newest item age, self-consistency; and per source:
agreement heatmap, lead-lag, unique contribution, the feedback funnel, weight against prior with history, and
weekly PSI drift. Alerts (item count down more than half, health under 0.3 for three days, PSI above 0.25)
only **suggest**; nothing is disabled automatically.

## Data model (Prisma, all additive)

All in `prisma/schema/intelligence.prisma`: `TrendScan` (one scan per workspace run, migration
`20261007120000_add_trend_scans`), `SourceCache`, `SourceHealthDaily`, `LocalEvent`, `WorkspaceLocation`,
`SourceObservation`, `TrendCluster`, `TrendFeedback`, `SourceReliability`, `TrendPostLink`, and on `TrendScan`:
`rankVersion`, `weightsVersion`, `weightsSnapshot`.

`SourceObservation` (table `"SourceObservation"`: `source`, `geoKey`, `signalId`, `kind`, `title`, `rawVolume`,
`sourceRank`, `intensity`, `observedAt`) is the per-source fetch log the v2 baselines and the reliability maths
read. It was called `TrendObservation` on the feature branch and was renamed in the merge with `main`, whose
trend fetcher already owns `TrendObservation` (traffic observations of a `TrendSignal`). The two are unrelated. Tenant tables (`WorkspaceLocation`, `TrendCluster`, `TrendFeedback`, `TrendPostLink`) have
the workspace-membership RLS rule; global tables have RLS on and no policy (server only). Migrations:
`20261018100000_source_cache_health`, `…110000_local_events`, `…120000_workspace_locations`,
`…130000_trend_observation_feedback`. Without `DATABASE_URL` everything runs against an in-memory store.

## Runbook

1. **Deploy the migrations** (`npm run db:deploy`). They only add tables and columns.
2. **Seed the calendar** (optional; the bundled file works without it): `npm run trends:seed-events`. The 2026
   and 2027 dates are curated by hand and **approximate: verify them against a panchang or an official
   holiday list**. `CALENDARIFIC_API_KEY=… npm run trends:import-events -- --year 2027 [--state IN-MH]`
   imports more.
3. **Backfill service areas**: `npm run trends:backfill-locations`.
4. **Schedule the weights job** — `vercel.json` (from `main`) schedules only the trend fetcher and insights
   crons so far; add `{ "path": "/api/cron/trend-weights", "schedule": "30 21 * * *" }` to its `crons` and set
   `CRON_SECRET`.
5. **Roll out ranking v2 safely**: set `TREND_SHADOW_MODE=true`, let scans run, watch
   `content.shadow.overlapTop10` and the report, then set `TREND_RANK_V2=true`. Turn `TREND_SAFETY_LLM` on
   separately.
6. **A source misbehaves**: `/admin/trends/sources`, then `TREND_SOURCES_ENABLED=-<source>` and redeploy.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Everything below, offline (parsers, rank v1 regression, rank v2 maths, reliability, safety, matching, location, calendar, cache, report, golden eval); the source registry, cache and health tests are `tests/trend-intel-sources.test.ts` (`tests/trend-sources.test.ts` is the cron fetcher's) |
| `npm run trends:scan -- --industry dermatologist --city "Kolkata, West Bengal"` | **Live** scan; prints source health, trends, matches. Sources that are off by default show `OFF` and do not count against the run |
| `npm run trends:pipeline -- --name "…" --pick 1` | **Live** end to end to a PNG |
| `npm run trends:eval` | Golden-set evaluation of v1 and v2 (`-- --groups`, `-- --write-baseline`) |
| `npm run trends:report` | Reliability report (`-- --json`) |
| `npm run trends:weights` | Run the nightly weights job now |
| `npm run trends:seed-events`, `trends:import-events`, `trends:backfill-locations`, `trends:import-pincodes` | Data jobs described above |

## Evaluation

`tests/fixtures/golden-trends/golden.json`: 325 (business, trend) pairs, 6 industries × 5 cities, each with a
fit grade 0–2 and a safe flag. `npm run trends:eval` and `tests/golden-eval.test.ts` (part of `npm test`, so
CI) compute precision@6, nDCG@6, coverage, locality share, **safety false-negative rate (must be 0)** and
over-block rate, for both versions, and fail on a safety miss or a drop of more than 0.05 from
`baseline.json`.

**Read the numbers with care.** The labels are one author's judgement and every pair is marked
`reviewed: false`; precision and nDCG are only as good as that. The playbook only offers trends it can write
about, so precision@6 is 1.0 and says little; nDCG@6 (v1 0.83, v2 0.80 at the time of writing) is the more
telling figure, and on this set v2 is **not** better than v1, which is why v2 stays behind a flag and shadow
mode comes first. The safety rules were extended after the first run found unsafe items reaching the
candidates, using the set's own unsafe examples, so zero misses on this set does not prove zero misses
elsewhere; the model review is the real second line of defence.

## Limitations and next steps

- The 2026/27 festival dates, the X WOEID table and the PIN prefix table are from memory or approximate (see above).
- Embedding clustering needs an embedding provider; none exists in the repository.
- Scraped sources can change without notice; the registry keeps them off by default and the report shows when
  one breaks.
- Reward signals for `approved` / `published` need the screens that approve and publish to call
  `recordGenerationEvent`; `main`'s publishing (flag `publishing`, off) does not call it yet, so those events
  stay empty until it does.
- Video formats are matched (reel beats, meme layouts) and `main`'s pipeline can render short videos, but
  `/api/trends/generate` still starts an image post.
- The cron trend fetcher (`src/lib/trends`) and this pipeline fetch some of the same feeds (Google Trends,
  Google News, autocomplete, YouTube) independently and share neither caches nor tables.
- The weights job and the report assume Postgres; in memory mode they run on empty data.
