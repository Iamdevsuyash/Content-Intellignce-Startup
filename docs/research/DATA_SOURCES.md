# Sitare — Data Source Research & Analysis

_Last reviewed: 3 September 2026_

Sitare answers six questions (what to post, what's trending, will it perform, why growth stalled, what competitors do, what the strategy should be). Each question needs a different class of data. This document records what data exists, how it can be obtained, what the constraints are, and how the MVP is designed so the demo dataset can be swapped for live sources without touching the UI.

## 1. Data classes the product needs

| Class | Used by | Fields | MVP source | Production source |
|---|---|---|---|---|
| Own-account analytics | Overview, Analytics, Predictor calibration | reach, impressions, likes, comments, shares, saves, views, follower series, posting hour | Seeded `DailyMetric` + `Post` (6 months, 50 posts) | Instagram Graph API / Facebook Graph API / YouTube Analytics API / LinkedIn Marketing API |
| Competitor public data | Competitors | posts, likes, comments, follower counts, cadence, format mix | Seeded `Competitor` + `CompetitorPost`, plus synthesised profiles for user-added handles | YouTube Data API v3 (public), Instagram Business Discovery (public business accounts), Meta Content Library (research only), third-party trackers |
| Trend signals | Trends, Ideas, Predictor | topic/hashtag interest, growth, competition, seasonality | Seeded `Trend` (12 trends with 12-week history) | Google Trends API (alpha, gated) or third-party Trends proxies, Instagram Hashtag Search, YouTube search/most-popular, internal cross-workspace aggregates |
| Content text | Generator, Optimizer, Strategist | captions, hooks, scripts | Seeded captions | Own-account media captions via Graph API |

## 2. Own-account analytics

### Instagram Graph API (Business / Creator accounts)
- Media-level insights via `GET /{ig-media-id}/insights` and account-level via `GET /{ig-user-id}/insights`. Available metrics include reach, impressions, engagement, saves, shares, views, likes, comments, profile activity. ([Meta docs](https://developers.facebook.com/docs/instagram-platform/insights/), [Elfsight guide 2026](https://elfsight.com/blog/instagram-graph-api-complete-developer-guide-for-2026/))
- Since Graph API v21 (Jan 2025) several legacy metrics were deprecated: `video_views` for non-Reels, `profile_views`, `website_clicks`, `email_contacts`, etc. Sitare's schema deliberately models the surviving core set (reach, impressions, likes, comments, shares, saves, views) so it maps cleanly. ([insightIQ](https://www.insightiq.ai/blog/instagram-insights-api), [Phyllo](https://www.getphyllo.com/post/how-to-use-instagram-api-for-social-media-analytics))
- **Retention constraint:** account-level (user) insights are only queryable for the last ~90 days; media-level insights persist up to ~2 years. Sitare therefore stores a `DailyMetric` snapshot per workspace per day — the ingestion job must run daily and archive, because 6-month trend lines cannot be back-filled later. The insights cron (`/api/cron/insights/sync`, every 6 hours) does this through the publishing provider (`fetchAccountInsights`), upserting yesterday and today per workspace; `?backfill=1` asks for up to 90 days and writes only what the provider returns. ([social-api.ai](https://social-api.ai/blog/social-media-analytics-api))
- Access requires a Facebook App, App Review for `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`, and the Instagram account linked to a Facebook Page. Tokens are long-lived (60 days) and must be refreshed.

### Facebook Pages
- Page Insights via `GET /{page-id}/insights` (page_impressions, page_engaged_users, page_fans, post-level reactions/shares/comments). Same app/review model as Instagram.

### YouTube
- **YouTube Analytics API** returns private channel metrics (views, estimatedMinutesWatched, averageViewDuration, subscribersGained, likes, traffic sources) for channels the user authorises (OAuth). ([KeyAPI](https://www.keyapi.ai/blog/youtube-analytics-api-documentation-2026), [OutlierKit](https://outlierkit.com/resources/youtube-api-guide/))
- **YouTube Data API v3** returns public video/channel statistics (viewCount, likeCount, commentCount, subscriberCount) for *any* public channel, which is what competitor benchmarking needs. Quota: 10,000 units/day by default; `videos.list` costs 1 unit, `search.list` 100 units, so competitor polling must favour `playlistItems.list` on upload playlists over `search`.

### LinkedIn
- Marketing API for organisation pages (followers, shares statistics). Requires partner-program approval; deprioritised for MVP (LinkedIn is modelled in the schema but not in the ingestion plan).

## 3. Competitor data

- **YouTube:** fully public via Data API v3. Sitare can track cadence, views per video, like/comment ratios and format (Shorts vs long-form by duration) without any competitor consent. ([Improvado](https://improvado.io/blog/youtube-analytics-guide))
- **Instagram:** the *Business Discovery* edge (`GET /{ig-user-id}?fields=business_discovery.username(handle){followers_count,media_count,media{like_count,comments_count,timestamp,media_type,caption}}`) returns public metrics for other Business/Creator accounts. Reach/saves are **not** exposed for third parties; Sitare estimates competitor reach from likes/comments and follower count (see `synthesiseCompetitor` in `src/app/api/competitors/route.ts`, which will be replaced by this call). Rate-limited to 200 calls/hour per user.
- **Facebook:** public Page posts are available via the Pages API only for pages you manage; competitor Pages need the Meta Content Library (academic/research access) or third-party tools.
- **Third-party aggregators** (Social Blade, Phyllo, insightIQ, Metricool) provide normalised competitor data across platforms under commercial licences and are a reasonable Phase-2 shortcut. ([Talks.co](https://talks.co/p/youtube-statistics-by-channel/), [CreatorBlade](https://creatorblade.com/analytics))

## 4. Trend signals

**Live today:** a background fetcher polls free sources — Google Trends "Trending Now" RSS
(`geo=IN`), GDELT DOC 2.0 (Indian news, 65 languages) and Calendarific (state holidays, optional
key) — and matches the results to each workspace. Source research, limits and risks:
[`research/TREND_SOURCES.md`](../research/TREND_SOURCES.md). The notes below cover richer, mostly
gated or paid options for later.

- **Google Trends:** Google announced an official Trends API in July 2025 (consistently scaled interest data, 5-year history, daily/weekly/monthly aggregation, region filters), but as of 2026 it is still an application-gated alpha and most developers cannot get keys. ([Google Search Central blog](https://developers.google.com/search/blog/2025/07/trends-api), [ScrapeBadger](https://scrapebadger.com/blog/does-google-trends-have-an-api-what-to-use-in-2026)) Practical options today are maintained third-party proxies (Apify, SerpApi, ScrapingBee) with the usual ToS/fragility caveats. ([ScrapingBee](https://www.scrapingbee.com/blog/best-google-trends-api/), [Apify](https://apify.com/api/google-trends-api))
- **Instagram Hashtag Search:** `GET /ig_hashtag_search` + `/{hashtag-id}/top_media|recent_media` gives per-hashtag top/recent posts (30 unique hashtags per 7-day window per user). Useful for hashtag volume and competition estimates.
- **YouTube:** `videos.list?chart=mostPopular&regionCode=IN&videoCategoryId=…` plus `search.list` on niche keywords ordered by date give topic momentum.
- **Internal signals:** once multiple workspaces exist, cross-workspace aggregates (which formats/categories are rising across all dental clinics) become Sitare's proprietary trend layer. The `Trend` model (trendScore, growthRate, competition, industryRelevance, opportunityScore, 12-week history) is designed to be computed from any of these inputs.

### How Sitare derives the trend metrics
| Metric | Definition |
|---|---|
| Trend Score | Normalised current interest index (0–100) relative to the industry's top topic |
| Growth Rate | Week-over-week change in interest/volume (%) |
| Competition | Share of industry accounts already publishing on the topic, weighted by their reach (0–100) |
| Industry Relevance | Keyword/embedding similarity between topic and the workspace industry vocabulary (0–100) |
| Opportunity Score | `0.30·Trend + 0.25·min(Growth/90,1)·100 + 0.20·(100−Competition) + 0.25·Relevance` |
| Label | Exploding (growth ≥ 60 & score ≥ 70), Early Opportunity (competition ≤ 35 & growth ≥ 25), Growing (growth ≥ 30), else Rising |

## 5. Performance prediction data

The predictor (`src/lib/scoring/performance-score.ts`) is a transparent heuristic so it works with zero external data, and every factor has an obvious live-data upgrade path:

| Factor | Weight | MVP signal | Live upgrade |
|---|---|---|---|
| Hook Strength | 0.22 | Pattern rules on the first line (numbers, questions, authority, transformation) | Fine-tuned classifier on hook → 3-second retention |
| Trend Relevance | 0.18 | Token overlap with active trends | Embedding similarity against live trend index |
| Industry Relevance | 0.15 | Industry keyword hits | Embedding similarity to industry corpus |
| Audience Interest | 0.15 | Category base rate × account category lift | Per-account category/format engagement from ingested insights |
| Competition | 0.10 | Inverted trend competition | Hashtag/topic saturation from Hashtag Search + Data API |
| Format | 0.12 | Platform×format base table × account format lift | Account's own format performance |
| Posting Time | 0.08 | Account best-hour table | Follower-online-hours (`online_followers` insight) |

**Calibration.** The weights above are the editorial prior and are not refitted. Once a workspace has 8+ published posts with a stored publish-time prediction (`Publication.predictedScore`, the raw heuristic score) and real insights (`Post.performanceScore`), `src/lib/scoring/calibration.ts` fits `adjusted = pivot + slope·(raw − pivot) + bias` by recency-weighted least squares (60-day half-life; posts under 3 days old are not judged), shrinks it toward no change by `n_eff / (n_eff + 10)`, and clamps it (bias ±15, slope 0.7–1.3). Below 8 posts, or if the fit would not have reduced the error on those posts, nothing is applied.

## 6. Demo dataset (SmileCare Dental Clinic, Varanasi)

Everything in the demo is generated deterministically (`src/lib/demo/seed.ts`, seeded PRNG) so charts are stable between server and client renders and across reloads:

- 50 posts across Instagram, Facebook, YouTube and LinkedIn, with category/format/hour multipliers that produce the patterns a real dental clinic sees (educational & before/after reels out-perform promotional images; evening posts out-perform mornings; a handful of "viral" reels).
- 183 days of daily metrics (reach, impressions, engagement, follower delta, profile visits) with post-driven spikes and 3-day spill-over, calibrated to end at 18,420 followers.
- 12 trends spanning topics, hashtags, reel formats, industry and seasonal opportunities (wedding season, Diwali, Oral Health Month) with 12-week history curves.
- 5 Varanasi competitors with 26-week follower history, format/category mix and 8 recent posts each.
- A populated calendar (published posts in the last 45 days + 15 upcoming items across all five statuses).

The same generator seeds PostgreSQL (`npm run db:seed`), so switching from Demo Mode to a database is a configuration change, not a code change.

## 7. Recommended ingestion roadmap

1. **Phase 1 (done):** Demo dataset + provider-agnostic AI. Since 2026-10-07 a background trend fetcher also ingests free sources (Google Trends *Trending Now* RSS, GDELT news, Calendarific holidays) into live `Trend` rows; see `docs/research/TREND_SOURCES.md`. No platform account data yet.
2. **Phase 2:** Meta OAuth (Instagram + Facebook) → daily `DailyMetric` snapshots + media insights; YouTube OAuth for Analytics API. Replace `StaticRepository` reads with Prisma; add an `ingestion/` worker.
3. **Phase 3:** Competitor tracking via YouTube Data API + Instagram Business Discovery; Hashtag Search for competition scores; Google Trends proxy for topic momentum.
4. **Phase 4:** Cross-workspace trend index and a learned predictor trained on Sitare's own ingested outcomes, replacing heuristic weights while keeping the same explainable factor output.
