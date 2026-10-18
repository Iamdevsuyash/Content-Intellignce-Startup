# Live scraping: what is left

Status of every trend source after the pipeline upgrade (branch `feature/live-trend-pipeline`). "Scraping"
here means reading web pages or unofficial endpoints that were not built for this use. Official feeds and
APIs are listed separately. All of this reflects the code; none of it was tested against the live sites in
this round.

Checked 2026-10-18 (merge of `feature/live-trend-pipeline` into `main`). It covers the live trend pipeline
(`src/lib/trend-intel/sources/`, see [reference/TREND_PIPELINE.md](../reference/TREND_PIPELINE.md)). The
separate cron trend fetcher (`src/lib/trends/sources/`) reads only feeds and APIs; its sources are in
[TREND_SOURCES.md](TREND_SOURCES.md).

## Still in the code and still scrapes (all OFF by default)

These only run if you opt in with `TREND_SOURCES_ENABLED` (for example `TREND_SOURCES_ENABLED=x,reddit`).
Each logs a warning when enabled. A disabled source shows as `skipped` in the scan report and makes no
network request.

| Source | What still scrapes | Where | Risk |
|---|---|---|---|
| **x** | HTML of `trends24.in` (country and city pages) and, as a fallback, `getdaytrends.com`. The official X trends API is paid and is not used. | `sources/x.ts` | Scraping third-party pages; layout can change without notice. |
| **instagram** | Route 2: the unofficial web endpoint `i.instagram.com/api/v1/tags/web…` and `instagram.com/explore/tags/…`. Route 3: HTML of `best-hashtags.com`. Route 1, the Graph API (`IG_ACCESS_TOKEN` + `IG_USER_ID`), is official and is tried first. | `sources/instagram.ts` | Routes 2 and 3 are scraping; Instagram blocks most server IPs. |
| **memes** | Meme Shorts via the YouTube results page (`ytInitialData` scrape, kept only for this source), plus Reddit meme communities. The imgflip route uses its public JSON API. | `sources/memes.ts`, `searchShorts` in `sources/youtube.ts` | YouTube page scraping; third-party images (the app uses the format and shows the picture only as a reference). |
| **linkedin** | LinkedIn posts that Google News indexes (`site:linkedin.com` queries on the Google News RSS). No LinkedIn page is fetched. | `sources/linkedin.ts` | Gray area; thin data. |
| **reddit** | Anonymous RSS and `www.reddit.com` listing pages (throttled hard, 5 s per request). The OAuth API (`REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET`) is used when set. | `sources/reddit.ts` | Reddit requires written approval for commercial use, even through the API. |

## Removed

- **YouTube Shorts page scraping** for the `youtube-shorts` source. It now uses only the YouTube Data API
  (`search.list` for "`<service>` `<city>`", last 7 days, by views) and is skipped without
  `YOUTUBE_API_KEY`. The only remaining YouTube page scrape is inside the opt-in `memes` source (above).

## Not scraping: official feeds and APIs (on by default)

| Source | What it reads |
|---|---|
| google-trends | Public "Trending now" RSS (`trends.google.com/trending/rss`), state feed with country fallback. A public feed, not a documented API; the state feed is unverified. |
| google-news | Google News RSS search. |
| google-suggest | Google autocomplete (`suggestqueries.google.com`). An unofficial but long-standing endpoint. |
| local-conditions | Open-Meteo forecast, air-quality and geocoding APIs (free, no key). |
| calendar | Bundled festival calendar; no network. |
| youtube-shorts | YouTube Data API v3 (needs a key). |

## Also still true

- Page-level fetching still goes through `http.ts` (browser-like headers, per-host spacing, retries). That
  stays for the feeds above and for any source you opt into.
- Opting a source in is a decision about its terms of service, not a technical switch. The registry records
  each source's `legalStatus` (`ok`, `downgraded`, `scrape-risk`, `approval-required`) in
  `src/lib/trend-intel/registry.ts`.
- To see which sources are broken or drifting, use `/admin/trends/sources` or `npm run trends:report`.
- To turn one off again: `TREND_SOURCES_ENABLED=-x`.

## If you want to remove scraping entirely

Delete `sources/x.ts`, the public-web and best-hashtags routes in `sources/instagram.ts`,
`sources/memes.ts` with `searchShorts`, `sources/linkedin.ts` and the RSS route in `sources/reddit.ts`, and
drop their entries from `TREND_SOURCES` in `src/lib/trend-intel/collect.ts` and from the registry. Replace them with official
APIs where you have access: X API (paid), Instagram Graph API, Reddit OAuth with approval.
