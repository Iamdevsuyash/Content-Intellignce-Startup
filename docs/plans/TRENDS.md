# Local trends for Content Ideas — plan

| | |
|---|---|
| Status | **Built** on `merge/live-trend-pipeline-with-main`, **not shipped**: release checklist below is open |
| Lane | B Content Intelligence |
| Flag | core (Content Ideas); the `/trends` page stays on `feature/trends`, flag `trends` off |
| Updated | 2026-10-18 |
| Related | [ARCHITECTURE](../reference/ARCHITECTURE.md#trend-ingestion) · [CONFIGURATION](../guides/CONFIGURATION.md) (*Trend fetcher*) · [DATA_MODEL](../reference/DATA_MODEL.md) · [TREND_SOURCES](../research/TREND_SOURCES.md) · [history/TREND_PIPELINE_AUDIT](../history/TREND_PIPELINE_AUDIT.md) |

## Goal

Content Ideas shows trends a local business can credibly post about: what is happening in its city and state,
its festivals and its weather, not only what India searches nationally. One trend engine does this: the
background fetcher in `src/lib/trends` (hourly fetch into shared `TrendSignal` rows, 6-hourly match into each
workspace's live `Trend` rows).

## Status

| Step | What | Status |
|---|---|---|
| 1 | Merge `feature/live-trend-pipeline` with `main`; extra modules (Co-worker, Customers, Appointments, Stock, plans) behind flags that are off; every workspace on `starter` | **Done** (`f877d72`) |
| 2 | One engine: keep `main`'s fetcher, remove the branch's on-demand scan (`src/lib/trend-intel`), keep its location model and festival calendar | **Done** (`eddbbc3`) |
| 3 | City and state regions, festival and weather sources, Google Trends per state, merged safety rules, source health | **Done** (`92549e9`) |
| 4 | Cross-source bonus; the model returns only usable matches | **Done** (`2c94533`) |
| 5 | Release (checklist below) | **Open** |

Verified so far: `npm run check` (720 tests); the 17 migrations applied to an empty Postgres give an empty
diff against the Prisma schema; one live fetch and match against the real public sources with the in-memory
repository and the offline model (Varanasi: Dussehra, AQI 161, Karwa Chauth among the top candidates).

## Decisions

- **`main`'s engine, not the branch's.** It fetches once for all businesses on a schedule and matches on the
  fast model tier (about 4 calls per workspace a day); the branch scanned per business on demand on the main
  tier, and its YouTube search would use the daily quota at about a dozen active businesses. Its ranking v2
  scored below v1 on its own test set.
- **Taken from the branch:** the service area (`WorkspaceLocation`, PIN code → state, city, coordinates,
  languages), the festival calendar, weather and air quality, Google Trends per state (checked live), the
  broader safety categories, source health counters, cross-source agreement.
- **Not taken:** the on-demand scan and `/trends` panel, ranking v2, the learning loop and nightly weights,
  the scraping sources (X, Instagram, memes, LinkedIn), the no-model playbook, and trend-aware generation
  (`GenerationInput.trend`; nothing on `main` calls it). All remain on `feature/live-trend-pipeline`.
- **Safety:** `main`'s broad words stay (a plain "fire" blocks; the branch's narrower rule missed "clinic
  fire"); words that are everyday Hindi or Hinglish ("aap", "fir") and clinic topics ("heart attack") pass.
- **Clinic rules:** the matching prompt already carries the NMC compliance lines (`ideaRules`), which are
  stricter than the branch's healthcare rules, so no second set.
- **Reddit stays on by default**, as on `main` (`TRENDS_REDDIT_DISABLED=true` switches it off).
- **Festival dates** in `data/local-events` (2026/27) were checked and are fine.

## Release checklist

1. **Teammate sign-off** on retiring `src/lib/trend-intel` (the author of `feature/live-trend-pipeline`).
2. **Local checks** in the merge worktree:
   - reset its local database (`npx prisma migrate reset` against the Docker Postgres in `.env.local`, never
     `.env`); its trend migrations changed after they were applied;
   - click through: onboarding with a PIN code (seeds the service area), *Settings → Service area* (save,
     confirm), Content Ideas with live trends, `/coworker` answering 404 while its flag is off;
   - one match run with a real model (about one fast-tier call per workspace) to judge relevance; the offline
     model scores by word overlap only.
3. **Small fix:** move the weather source after autocomplete in `TREND_SOURCES`. Weather makes requests per
   city inside the fetch run's 40 s budget; at 2 cities today this is fine, at dozens it would crowd out news
   and local search.
4. **Push and open the PR**; CI green.
5. **Migrate live before deploying** ([DEPLOYMENT](../guides/DEPLOYMENT.md)): `npx prisma migrate status`
   (read-only), then `npm run db:deploy`. Five new migrations, all additive: `add_coworker_and_customers`,
   `add_plans_stock_appointments` (adds `Workspace.plan`, read by every workspace query), `source_health`,
   `local_events`, `workspace_locations`.
6. **Optional data jobs:** `npm run trends:backfill-locations` (service areas from the free-text locations; 2
   of the 7 live workspaces cannot be placed and need *Settings → Service area*), `npm run trends:seed-events`
   (only to edit the calendar in the database).
7. **Merge and deploy.** No new environment variables.
8. **After deploy:** let one hourly fetch and one 6-hourly match run, then read `GET /api/cron/trends/debug`
   (bearer `CRON_SECRET`): signals per source, a week of source health, each workspace's candidates.
9. **Rollback:** revert the code; the migrations only add tables and columns, so older code ignores them.

## Risks

- Google Trends RSS and Autocomplete are undocumented; they can change without notice. Source health shows it.
- The PIN table is prefix-level (most PINs resolve to a state, about 65 metro prefixes to a city) until the
  official directory is imported with `npm run trends:import-pincodes`.
- Weather and the state feeds add requests per run; see step 3 of the checklist.

## Open work

After the release, roughly in order of value:

- **Trend → post:** pass the live trend a Content Idea came from into Create Post (title, angle, solemn flag)
  so the script and image prompts use it. The branch's `GenerationInput.trend` is a starting design.
- **Use the customer languages** stored with the service area: regional Google News editions and native-script
  autocomplete queries (tables exist in `src/lib/trends/location/pincode.ts`).
- **Show the source on live trend cards** (needs a `Trend` column) and a small admin view of source health
  instead of the JSON debug route.
- **Feedback:** record which live trends owners open, dismiss or turn into posts, before any learned weights.
- **Calendar upkeep:** add 2028 to `data/local-events` during 2027.
