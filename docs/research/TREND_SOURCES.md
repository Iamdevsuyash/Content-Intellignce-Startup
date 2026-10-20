# Trend sources research — free trending-keyword feeds

Research date: 2026-10-06. Method: multi-source web research with adversarial verification
(each claim checked by three independent verifiers; a claim needed 2 of 3 to survive).
24 sources fetched, 25 claims verified, 21 confirmed, 4 refuted. Free tiers and prices change
quickly — re-check before depending on a vendor.

Scope: free (or generous free-tier) sources a background **trend fetcher** can poll for
trending keywords, topics, news stories, events and people — keywords only, not full datasets —
so Sitare can match them to each business and turn them into content ideas. India first, any
region later.

## Summary

The cheapest workable stack is three free sources behind a source-adapter interface:

1. **Google Trends "Trending Now" RSS** — the primary keyword signal for India.
2. **GDELT DOC 2.0** — multilingual Indian news and events.
3. **Calendarific (free tier)** — national, state and religious holidays for seasonal content.

Signals are stored once (shared by all workspaces), de-duplicated, scored for velocity/freshness,
then matched to each business with one batched LLM call that also applies brand-safety rules.
Scheduling uses Vercel Cron (Supabase `pg_cron` is the free alternative). See
`docs/reference/ARCHITECTURE.md` → *Trend ingestion* for how this is built.

## Recommended sources

| Source | Cost / limits | Fields returned | Geo | Risks | Confidence |
|---|---|---|---|---|---|
| **Google Trends RSS** `https://trends.google.com/trending/rss?geo=IN` | Free, no key, no cookies | Search query, `ht:approx_traffic` bucket (`200+`, `1000+`, `10000+`…), `pubDate`, picture + picture source, ~3 related news items (title, URL, outlet, image) | Country (`geo=IN`); city not confirmed | Undocumented and unofficial — may change or disappear without notice. Traffic buckets are coarse; description/snippet fields are empty | High (fetched live 2026-10-06, 3-0) |
| **GDELT DOC 2.0 API** | Free | Article lists / timelines over machine-translated coverage in 65 languages incl. Hindi, Bengali, Tamil, Telugu, Marathi, Urdu | Country, via `sourcecountry:india` (or FIPS `IN`) and `sourcelang:` | Country filter is the **outlet's** location, not where the story happens. Lookback window not verified (the "rolling 3 months" claim was refuted) | High (3-0) |
| **Calendarific** | Free: $0, 500 calls/month, attribution required, 1 language, limited historical/upcoming data, quarterly updates | National, local and religious holidays (230+ countries, 3,300+ states/regions per vendor) | State, via `location` (ISO 3166-2, e.g. `in-ka`) | Vendor-reported coverage. Fetch once per region per quarter and cache | High (3-0) |

Observed while building the fetcher (2026-10-06): the Google Trends feed returned only **10 items**
per fetch (mostly sports, celebrities and exam results), which is why matching to each business
matters more than volume. GDELT answered **HTTP 429** ("one request every 5 seconds") to every
request from the development machine, even after a 45 s pause. The GDELT adapter was written
against the documented `artlist` JSON format and still needs a live check from the deployed
environment. Re-checked 2026-10-07: still 429 on a single, well-spaced request (with either a curl
or a browser User-Agent), and each 429 took ~12 s to arrive. The fetcher therefore runs GDELT last,
gives sources a 40 s budget inside the route's 60 s limit (`FETCH_BUDGET_MS` in `ingest.ts`), and
keeps the results of earlier GDELT queries when a later one is throttled.

## Live test of more sources (2026-10-14)

Probed from the development machine, then built into `src/lib/trends/sources/` (see `docs/reference/ARCHITECTURE.md` → *Trend ingestion*).

| Source | Result | Notes |
|---|---|---|
| Google News RSS search `news.google.com/rss/search?q=…+when:2d&hl=en-IN&gl=IN&ceid=IN:en` | Works, keyless | Industry headlines with outlet. Mixed relevance: some non-Indian stories; adding "India" to the query swaps them for business news and press releases, so the matcher does the filtering. Replaced GDELT. |
| Google Autocomplete `suggestqueries.google.com/complete/search?client=firefox` | Works, keyless | Real local demand ("dentist in lucknow gomti nagar"). Unofficial. |
| Reddit `…/r/<sub>/hot.rss` | Works, keyless | The `.json` endpoint is 403. Unauthenticated allowance is about one request a minute (`x-ratelimit-*` headers). Posts are mostly professional chatter (r/Dentistry), so expect low relevance for consumer-facing businesses. Datacenter IPs (Vercel) may be blocked more aggressively — verify after deploy. Reddit OAuth would lift the limit. |
| YouTube Data API `videos.list?chart=mostPopular&regionCode=IN` | Needs a free API key (403 without) | Official. Built against the documented response shape; **never run against the live API**. |
| Wikimedia top pageviews | Works | Global and US-centric (Main_Page, Special:Search); not built. |
| Bluesky `getTrendingTopics`, Mastodon `trends/tags` | Work | Mostly US politics and hobby tags; not built. |
| getdaytrends.com / trends24.in (X/Twitter hashtags) | Reachable | Third-party scrapes of X; fragile and a terms-of-service grey area; not built. |
| TikTok Creative Center, Instagram | No free access | No usable endpoint. Trending audio, formats and hashtags on these platforms need a paid vendor or a hand-curated format library. |
| GDELT | HTTP 429 again | Kept as an opt-in source. |

## Avoid

| Source | Why |
|---|---|
| **NewsAPI.org free Developer plan** | Development only — terms forbid staging and production use "including internally". 100 requests/day with no top-up, articles delayed 24 h, 1-month search window. (3-0) |
| **pytrends** | Archived (read-only) ~17 April 2025; last release v4.9.2 (April 2023). (3-0) |
| **trendspy** | MIT, supports country/region/city geo, but single maintainer at v0.1.6 (Dec 2024) — high breakage risk. Python-only, so it needs a sidecar. (2-1) |

Paid fallbacks if Google Trends data becomes essential: **SerpApi** (250 searches/month free,
$25/month for 1,000), **DataForSEO** (~$0.0027 per task, up to 5 keywords per task),
**Bright Data** (~$1.50 per 1,000 requests). Pricing came partly from a competing vendor's blog.

## Open-source projects

| Project | Licence | Use for Sitare |
|---|---|---|
| **RSSHub** (~46k stars, actively maintained) | AGPL-3.0 | Most reusable adapter layer: turns many sites into RSS so one feed parser covers them. Self-host with Docker as a separate service (public instances are rate-limited). AGPL obligations apply if modified and served over a network. Routes are scrapers — verify each route before relying on it (the "1,000+ routes incl. YouTube, X, Reddit" claim was refuted). |
| **DailyHotApi** | MIT, TypeScript/Node | ~56 hot-list routes, almost all Chinese platforms (only GitHub, Hacker News, Product Hunt, NYT are global). Its one-module-per-source design is the pattern Sitare copies. |
| **TrendRadar** / **newsnow** | — | TrendRadar does no scraping itself; it reads newsnow's API (self-hostable) and RSS/Atom feeds. Chinese platforms — reference only. |

## Architecture notes

- **Scheduling.** On hosted Supabase, `pg_cron` → `net.http_post()` (`pg_net`) can call an Edge
  Function or API route as often as every minute with no external cron service. Supabase
  advises ≤ 8 concurrent jobs, each under 10 minutes; `pg_net` is async (responses land in
  `net._http_response`); keep credentials in Vault. Sitare uses **Vercel Cron** instead so the
  schedule lives in the repo (`vercel.json`); `pg_cron` stays the fallback if Vercel's plan
  limits get in the way (Hobby allows daily crons only).
- **De-duplication.** Reference pipeline (NewsCatcher): cosine > 0.95 flags candidates, then
  Levenshtein confirms (0.97 titles / 0.92 content), keep one parent, compare against the last
  7 days. Supabase's example flags near-duplicates at cosine distance 0.01–0.17 with
  `all-MiniLM-L6-v2`. Thresholds are model- and data-specific; short keywords need looser
  values (~0.80–0.90 similarity). Sitare starts with normalised keys + token Jaccard and can
  move to pgvector once the AI layer exposes embeddings.
- **Clustering / topics over time.** BERTopic (sentence-transformers → UMAP → HDBSCAN →
  c-TF-IDF) has `topics_over_time()` for per-period frequencies and `partial_fit` for online
  updates (only with incremental components). Python-only and HDBSCAN marks many short texts
  as outliers — deferred.

## Refuted claims

| Claim | Vote |
|---|---|
| GDELT DOC 2.0 searches a rolling 3-month window | 0-3 |
| RSSHub has 1,000+ routes including YouTube, X, Reddit, Telegram, Hacker News | 0-3 |
| TrendRadar is GPL-3.0 and pulls 11 Chinese platforms directly | 0-3 |
| Google's official Trends API (July 2025) is a gated alpha without "Trending Now" data | 1-2 (status unclear) |

## Gaps — not verified, not ruled out

- **Sources:** Hacker News, GNews, Pinterest Trends, Exploding Topics, local-event APIs, Reddit
  OAuth. TikTok and Instagram trend data has no free route (see the live test above).
- **Methods:** relevance scoring against a business profile, velocity/decay formulas, brand-safety
  filtering and trend-jacking practice. Sitare's current design for these is engineering
  judgement, not verified research.
- **Geo:** no source confirmed city-level trends for India. Best available: country (Google
  Trends RSS, GDELT) and state (Calendarific).

## Hashtag scrapers (`src/lib/hashtags`)

Separate from the trend signals above: they feed the hashtags on a post, not the ideas. Both are keyless HTML
scrapes of undocumented pages (tolerant parsers, never throw, cached six hours, checked 2026-10-20):

- **best-hashtags.com** `/hashtag/<keyword>/`: the tags used with an industry keyword, in panels from most
  popular (`top`, `popular`) to niche (`medium`, `easy`, `exact`). The tier is the competition signal.
- **trends24.in** `/india/`: what is trending on X in the country right now (newest hourly card, `#tags` only).
  It has no real per-city data (city pages return the country list).
- instagram.com is not scrapable (login wall, and blocked on the dev network); mastodon.social was unreachable.

### How the hashtags on a post are chosen

Instagram allows 5 per post. `selectHashtags` (`src/lib/hashtags/select.ts`) fills them as: (1) the business's
own tag (`#smiledentalcare`), (2) the best local tag (`#lucknowdental`), (3-5) the best scored of the rest.
Candidates are the scrapes above, the LLM's own tags, words from the post and offer, and the Content Idea's tags.

`score = 0.40 relevance + 0.30 reach + 0.15 trending momentum + 0.15 local (+0.05 if two sources agree)`

- **relevance:** how much the tag is about this post (its words, the offer, the industry). Below 0.3 a tag is
  dropped however it trends, so a phone-sale hashtag never lands on a dentist's post. The Content Idea's own tags skip the gate.
- **reach:** niche tiers (`easy`, `exact`, `medium`) beat giants (`top`, `popular`); for tags of unknown size, longer
  compounds beat short generic words. At most one giant is allowed.
- Near-duplicates (`#dentist`/`#dentistry`) are skipped, filler words (`#offer`, `#free`) are never tags, and on a
  solemn occasion trending tags are not used.
- Scraping is skipped for mock/offline runs and when `HASHTAGS_SCRAPE_DISABLED=true`; it has an 8 s budget, then the
  post goes out with the tags it already has. Other platforms keep the script's own hashtags.

## Sources

- https://trends.google.com/trending?geo=IN · https://trends.google.com/trending/rss?geo=IN
- https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
- https://calendarific.com/pricing · https://calendarific.com/api-documentation
- https://newsapi.org/pricing
- https://github.com/GeneralMills/pytrends · https://pypi.org/project/trendspy/
- https://apiserpent.com/blog/pytrends-dead-google-trends-data-2026 (competing-vendor blog)
- https://github.com/DIYgod/RSSHub · https://github.com/imsyy/DailyHotApi · https://github.com/sansan0/TrendRadar · https://github.com/ourongxing/newsnow
- https://supabase.com/docs/guides/functions/schedule-functions · https://supabase.com/docs/guides/cron
- https://www.newscatcherapi.com/docs/news-api/guides-and-concepts/articles-deduplication
- https://bertopic.readthedocs.io/en/latest/ · https://maartengr.github.io/BERTopic/getting_started/topicsovertime/topicsovertime.html
