# Local trends for Content Ideas — plan

| | |
|---|---|
| Status | **Built** on `merge/live-trend-pipeline-with-main`, **not shipped**: checklist steps 1–3 done; PR, live migrations and deploy open |
| Lane | B Content Intelligence |
| Flag | core (Content Ideas); the `/trends` page stays on `feature/trends`, flag `trends` off |
| Updated | 2026-10-19 (trend → post on `feature/trend-to-post`) |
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
| 5 | Release checklist steps 1–3: sign-off, local click-through and real-model match, weather after local search | **Done** |
| 6 | Release checklist steps 4–9: PR, live migrations, deploy, post-deploy check | **Open** (PR pushed) |
| 7 | Trend → post: the idea's trend (name, angle, hashtags, solemn flag) reaches the script, caption and image prompts; a removable "Based on" chip in Create Post | **Built** on `feature/trend-to-post` |
| 8 | Content Ideas stable for real businesses: live trends only (no seeded demo trends), starter topics before the first match, AI recommendations on request | **Built** on `feature/trend-to-post` |
| 9 | Clinic rules for every clinic type; ideas the ruleset flags are dropped before they are stored or shown | **Built** on `feature/trend-to-post` |
| 10 | Ideas in English and Hinglish: for businesses whose customers speak Hindi the matcher also writes each kept trend's name, angle and ideas in Roman-script Hindi in the same call, stored in `Trend.hinglish`; Content Ideas opens in Hinglish for them, has an English / Hinglish switch and sends the chosen wording to Create Post; trends re-match when the language or service area changes (flag `hinglishIdeas` adds the copy for every business) | **Built** on `trend-ideas-hinglish` (replaces #28's whole-text Hinglish), offline model only; needs the lead's approval and a run on a real model |

Verified so far: `npm run check` (720 tests); the 17 migrations applied to an empty Postgres give an empty
diff against the Prisma schema; one live fetch and match against the real public sources with the in-memory
repository and the offline model (Varanasi: Dussehra, AQI 161, Karwa Chauth among the top candidates).

Local release check (2026-10-19, Docker Postgres reset and reseeded, `AI_FALLBACK_TO_MOCK=false`):

- Onboarding a dental clinic with PIN 221005 stored the service area Varanasi, Uttar Pradesh (locality Lanka,
  languages hi and en). *Settings → Service area* showed it prefilled and saving set `confirmedAt`.
  `/coworker` shows *Page not found* while its flag is off.
- One fetch took 11 s, every source ok: 113 signals across `IN`, `IN-UP` and `IN-UP:varanasi`.
- One match on Gemini (`mock: false`) took 13 s for 2 workspaces: 40 candidates each, 7 and 10 kept. The
  clinic's 10 live trends were all relevant (Varanasi AQI, gum disease, fluoride for children, *finding
  dental care in Lanka*, Diwali), and Content Ideas showed their 30 ideas marked *Live*.
- Found and fixed: the Service area section was English only and always said the area was guessed from the
  city name; it now has Hindi and English strings and says when the area came from the PIN code.
- Found, not fixed here: 2 of the 30 ideas would break clinic advertising rules ("a before-and-after case",
  "a pre-Diwali teeth cleaning special"). Dental clinics get no compliance ruleset (`complianceDefaults`
  covers only skin and general physician), so no rules reach their prompts; see *Open work*.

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
- **Hinglish trend text** (a design partner asked, 23 Oct 2026; first shipped in #28, reworked on `trend-ideas-hinglish`):
  the trend text stays English and the matcher writes a Hinglish copy (`Trend.hinglish`) for each business whose customers
  speak Hindi and whose posts are English or Hindi (`showsTrendsInHinglish` in `src/lib/trends/regions.ts`). "Customers speak"
  is the service area's language list in Settings (pre-filled from the state, editable); without a saved area, the onboarding
  languages plus the free-text location's state defaults. Content Ideas opens in Hinglish for those businesses, with a switch
  back to English. Saving the post language, location or industry (profile) or the service area re-matches that business
  straight away (`rematchWorkspaceTrends`, after the response) instead of waiting for the daily run. The `hinglishIdeas` flag
  now only adds the copy for every business. The post language is not touched.
- **Reddit stays on by default**, as on `main` (`TRENDS_REDDIT_DISABLED=true` switches it off).
- **Festival dates** in `data/local-events` (2026/27) were checked and are fine.

## Release checklist

1. ✅ **Teammate sign-off** on retiring `src/lib/trend-intel` (the author of `feature/live-trend-pipeline`).
2. ✅ **Local checks** in the merge worktree (results under *Status*):
   - reset its local database (`npx prisma migrate reset` against the Docker Postgres in `.env.local`, never
     `.env`); its trend migrations changed after they were applied;
   - click through: onboarding with a PIN code (seeds the service area), *Settings → Service area* (save,
     confirm), Content Ideas with live trends, `/coworker` answering 404 while its flag is off;
   - one match run with a real model (about one fast-tier call per workspace) to judge relevance; the offline
     model scores by word overlap only.
3. ✅ **Small fix:** move the weather source after autocomplete in `TREND_SOURCES`. Weather makes requests per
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

- **Legal review of the clinic ruleset for dentists.** Dental clinics now use the NMC-based ruleset; the
  Dental Council of India's code is similar but has not been checked clause by clause.
- **Wording the checker misses:** a festive "special" for a clinic passed the keyword rules in the live run.
  The prompts now carry the rules for every clinic, which should stop most of these at the source.
- **Trend → post for the reel-script tool** (`/generator?view=script`): it still gets the topic only.
- **Use the customer languages** stored with the service area: regional Google News editions and native-script
  autocomplete queries (tables exist in `src/lib/trends/location/pincode.ts`).
- **Show the source on live trend cards** (needs a `Trend` column) and a small admin view of source health
  instead of the JSON debug route.
- **Feedback:** record which live trends owners open, dismiss or turn into posts, before any learned weights.
- **Calendar upkeep:** add 2028 to `data/local-events` during 2027.
