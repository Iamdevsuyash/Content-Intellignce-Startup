# Live Trend Pipeline — Architecture

Sitare scrapes what is getting attention **right now and near the business** (search, X, YouTube
Shorts, Instagram hashtags, Reddit, memes, LinkedIn, local news, weather and air quality),
filters out what a brand must not touch, picks the trends a specific business can credibly
ride, and turns one into a branded post through the existing generation pipeline.

```
Business profile ──► location + vocabulary ──► 10 source adapters (parallel, cached, polite)
                                                   │  TrendSignal[] (one shape for every platform)
                                                   ▼
                                    rank: cluster · momentum · locality · recency
                                          · cross-platform bonus · safety filter
                                                   │  RankedTrend[]
                                                   ▼
                                    match: LLM business fit  ─or─  rules playbook
                                                   │  TrendMatch[] (angle, hook, format, visual)
                                                   ▼
                       GenerationInput.trend ──► script → storyboard → asset selection
                                                 → image generation → composition → QC
                                                   ▼
                                       1080×1350 branded post + caption + hashtags
```

Related: [ARCHITECTURE.md](ARCHITECTURE.md) · [GENERATION_PIPELINE_PLAN.md](GENERATION_PIPELINE_PLAN.md) ·
[CONFIGURATION.md](CONFIGURATION.md) · [API.md](API.md)

## Where the code lives

| Concern | File | Notes |
|---|---|---|
| Contracts | `src/lib/trend-intel/types.ts` | `TrendSignal`, `RankedTrend`, `TrendMatch`, `TrendScanContent`, `SourceReport` |
| Polite HTTP | `src/lib/trend-intel/http.ts` | Per-host spacing, retries with `Retry-After`, 30-min shared cache, request coalescing, RSS/HTML helpers, Indian number parsing (lakh/crore) |
| Location | `src/lib/trend-intel/location.ts` | "Varanasi, Uttar Pradesh" → city, state + ISO code (`IN-UP`), country, `hl`, coordinates (Open-Meteo geocoding; static tables offline) |
| Vocabulary | `src/lib/trend-intel/vocabulary.ts` | Per-industry keywords, search terms, seed hashtags, subreddits, "bridges"; business words from services/description |
| Sources | `src/lib/trend-intel/sources/*.ts` | One adapter per platform (below) |
| Collector | `src/lib/trend-intel/collect.ts` | Runs all adapters in parallel, 30 s budget each; failures become report rows, never scan failures |
| Ranking + safety | `src/lib/trend-intel/rank.ts` | Pure functions |
| Matching | `src/lib/trend-intel/match.ts` | `runAITask` (provider-agnostic) with Zod schema; short keys `T1…` so the model cannot invent trends |
| Rules playbook | `src/lib/trend-intel/playbook.ts` | No-LLM matching: opportunity types → industry-specific angle, hook (≤ 40 chars), format, visual |
| Orchestration | `src/lib/trend-intel/service.ts` | `scanTrends`, `startTrendScan` / `runTrendScan` (persisted), `matchToGenerationInput` |
| Pipeline hand-off | `src/lib/pipeline/trend.ts`, `stages/script.ts`, `stages/storyboard.ts` | Trend brief in the copy and art-direction prompts; trend hashtags lead |
| API | `src/app/api/trends/scan`, `src/app/api/trends/generate` | Async job + polling, like generations |
| UI | `src/components/trends/live-trends.tsx` | Trends page → "Live trends for your business"; Generator shows "Riding a live trend" |
| Persistence | `TrendScan` (Prisma + in-memory) | Migration `20261007120000_add_trend_scans` (RLS) |

## Sources

Every adapter returns `{ signals, via }`; `via` names the route that answered so the UI shows how
the data was obtained. Official APIs are used when credentials exist; public pages otherwise.

| Source | What it captures | Route (in order) | Locality | Notes |
|---|---|---|---|---|
| Google Trends | Searches spiking today, approx. volume, picture, news links | Public "Trending now" RSS for the country **and the state** (`geo=IN-UP`) | region / country | State feed is the most local search signal available without a key |
| Google News | What is happening in the city this week | News RSS search `"<city> when:3d"` | city | Mostly used as local context; politics/crime filtered |
| Google search demand | What locals type about the niche ("teeth whitening cost in varanasi", "dentist varanasi lanka") | Autocomplete for `<service> <city>` | city | Job searches dropped. Strongest local-intent signal |
| X (Twitter) | Trending hashtags/topics, persistence across hours | trends24.in city page → country page → getdaytrends.com | city / country | Official trends API needs a paid tier |
| YouTube Shorts | Niche Shorts getting views (local, this week, under the top hashtag) | Data API v3 with `YOUTUBE_API_KEY` → `ytInitialData` on public search/hashtag pages (Shorts filter) | city when the title names it, else country | View counts parsed incl. "27 lakh views" |
| Instagram | Hashtag volumes for the niche and the city; top posts with a token | Graph API Hashtag Search (`IG_ACCESS_TOKEN` + `IG_USER_ID`) → public web endpoint → best-hashtags.com post counts | city tags / global | Instagram blocks anonymous servers on many networks; the fallback still gives real IG post counts |
| Reddit | City, country and industry community discussion | OAuth API with `REDDIT_CLIENT_ID/SECRET` (scores, comments) → public RSS (multireddit, one request) | city / country | Anonymous RSS is throttled (429); spacing 5 s per host |
| Memes | Meme formats and templates people are remixing | Reddit meme subs (+ templates sub) · imgflip templates API · this week's meme Shorts on YouTube | country / global | Any one route is enough; pictures are third-party (see *Rights*) |
| LinkedIn | Professional conversation in the industry | LinkedIn posts/articles indexed by Google News (`site:linkedin.com`, 14 days) | country | No public trends API; job ads filtered |
| Local conditions | Heatwave, cold wave, heavy rain, UV, humidity, **AQI**, season | Open-Meteo forecast + air-quality APIs | city | Only notable conditions become signals (an ordinary day yields none) |

Live check on 2026-10-07 for a dental clinic in Varanasi: **10/10 sources, ~285 signals, ~20 s**
(`npm run trends:scan`).

## Ranking

All pure functions in `rank.ts`, unit-tested.

- **Momentum (0–100, per source):** volume percentile (log scale; ties take the mid-rank) blended
  65/35 with list position; X trends get up to +20 for hours on the list; conditions use their
  intensity (e.g. AQI 158 → 69).
- **Score:** `momentum × sourceWeight × localityWeight × recency + corroboration`
  - source weight: Google Trends 1.0 · X / YouTube Shorts / local conditions 0.9 · Instagram / memes 0.8 · Reddit 0.75 · Google search / News 0.7 · LinkedIn 0.6
  - locality: city 1.0 · region 0.9 · country 0.75 · global 0.55
  - recency: items older than 7 days fade to 0.5 over a month
  - corroboration: +10 per extra platform carrying the same trend (max +25)
- **Clustering:** titles are normalised (accents, camel-case hashtags, Devanagari marks) and merged
  on token Jaccard ≥ 0.5, or containment for short titles (`#Diwali` ↔ `Diwali 2026 date`). A
  single tag inside a long video title is *not* the same trend.
- **Relevance (0–100):** business vocabulary hits (industry keywords + services + profile words);
  conditions start at 55 (+20 for health, beauty, food, fitness); memes 30.
- **Safety:** death/tragedy, crime and legal cases, accidents/disasters, violence/war, politics,
  religion/caste/communal, adult/gambling/substances → `safe: false` with a reason. Unsafe trends
  are kept in the scan for transparency (UI: "Show N filtered") but never offered for content.
- **Candidates for matching:** safe trends ordered by `0.55·score + 0.45·relevance`, max 6 per
  source, 30 total — one noisy platform cannot crowd out the rest.

## Matching a trend to the business

`matchTrendsToBusiness` sends the business profile (`summarizeBusiness`), the audience location
and the candidates to the configured LLM through `runAITask` (Claude / OpenAI / Gemini / any
OpenAI-compatible endpoint). The model returns up to 6 picks with `fitScore`, `angle`, `hook`,
`localConnection`, `format` (meme / reel / carousel / image / story), `formatNotes`, `visualIdea`
(original image, never a copy of the meme), `hashtags` and `risk`. Healthcare businesses get
extra rules (no cure claims, fear-mongering, before/after promises, medicine names or doses).

Without a model — or if it returns nothing valid — the **rules playbook** (`playbook.ts`) does
the matching deterministically:

| Opportunity | From | Example (dental clinic, Varanasi) |
|---|---|---|
| condition | weather / AQI / season | AQI 157 → "Smoggy air? Your mouth notices too" (image) |
| local-search | Google autocomplete | "teeth whitening cost in varanasi" → "Teeth whitening cost in Varanasi?" (FAQ carousel) · "dentist varanasi lanka" → "Looking for a dentist in Lanka?" |
| niche-format | relevant Shorts / topics | "Fixing clear aligners…" → "Aligners: myth or fact?" (reel beat) |
| meme | meme formats (friendly/witty brands only) | setup/punchline meme with an original reaction-shot image |
| hashtag | busy relevant hashtag | tip post carrying the tag |
| local-moment | relevant city news | joins the local conversation |

At most two ideas per type and no duplicate hooks, so the shortlist is varied.

## Into the content pipeline

`matchToGenerationInput(match)` builds a normal `GenerationInput` with an extra `trend` block
(validated by `generationInputSchema`). The server rebuilds it from the stored scan
(`POST /api/trends/generate {scanId, trendId}`), so the browser never supplies trend text.

- **script:** a "LIVE TREND TO RIDE" brief (angle, hook, why locals care, format; meme →
  setup/punchline). Trend hashtags always lead the final tags (`mergeTrendHashtags`).
- **storyboard:** the visual direction; memes echo the *structure* with an original photo.
- **asset selection / image generation / composition / QC:** unchanged — the business's own
  photos are still preferred, text is typeset by the composer, QC checks copy, claims and contrast.

## Images: "use the picture of the meme or topic"

Trend pictures (news photos, Shorts thumbnails, meme images) are third-party content. Sitare
stores the URL and credit with the trend and shows it as a **reference** next to the match. The
post itself uses an **original** generated image (or the business's own photo) that follows the
trend's visual idea. Reusing the actual meme picture in a commercial post needs the rights
holder's permission; if a business has it, upload the image to Brand Assets and pick it in the
generator.

Image providers (`src/lib/ai/image/`): Cloudflare Workers AI (FLUX.2 klein, free tier),
**Hugging Face Space** (FLUX.1-schnell, works without a key within a small anonymous ZeroGPU
quota; `HF_TOKEN` raises it; WebP output is converted to PNG with sharp), offline mock.

## Execution, efficiency and cost

- **Async:** `POST /api/trends/scan` creates a `TrendScan` row and returns 202; the scan runs in
  `after()`; the UI polls `GET /api/trends/scan`. A running scan is reused; a ready one younger
  than 15 minutes is returned unless `force: true`. Stale scans fail after 4 minutes.
- **Shared cache:** every fetch is cached for 30 minutes (geocoding 7 days, hashtag pages 12 h,
  weather 3 h) and concurrent identical requests share one in-flight promise, so businesses in
  the same city cost one fetch per source per window.
- **Polite:** per-host spacing (Reddit 5 s, YouTube 0.8 s, Google 0.4 s), max 2–3 attempts,
  `Retry-After` honoured, browser-like headers, no login walls bypassed.
- **Bounded:** ~20 HTTP requests per uncached scan; one LLM call for matching (~2.5k tokens).
  Images: $0 on Cloudflare's free tier or the HF Space; ~$0.002 at paid Workers AI rates.

## API

| Route | Body | Returns |
|---|---|---|
| `GET /api/trends/scan` | — | Latest `TrendScan` (status `running` / `ready` / `failed`; `content: TrendScanContent`) or `null` |
| `POST /api/trends/scan` | `{ force?: boolean }` | 202 + scan (new or running), or 200 + fresh ready scan |
| `POST /api/trends/generate` | `{ scanId, trendId, platform?, notes? }` | 202 + `ContentGeneration`; poll `GET /api/generations/[id]` |

## Testing

| Command | What it does |
|---|---|
| `npm test` (`tests/trend-intel.test.ts`, `tests/trend-platform.test.ts`) | Parsers for every source (fixtures), number parsing, location, safety, ranking/clustering, candidate balance, playbook hooks, mock matching, generation hand-off, a full `scanTrends` with stubbed network, HF provider, local auth, scan persistence |
| `npm run trends:scan -- --industry healthcare-dental --location "Varanasi, Uttar Pradesh"` | **Live** scrape of all sources; prints source health, top trends (with unsafe reasons) and matches; exits 1 if fewer than half the sources answer |
| `npm run trends:pipeline -- --name "Kashi Smile Dental Studio" --pick 1` | **Live** end to end: register business → scan → match → generate the post → `.data/trend-post-1.png` |

Run them from the project folder. `--industry` takes an id (`healthcare-clinic`) or an everyday name (`dermatologist`, `dentist`, `gym`, `salon`, `cafe`, …); `--city` (or `--location`) is cleaned up (`"<kolkata, westbengal"` → `Kolkata, West Bengal`). In **PowerShell** a bare `--` is swallowed, so either quote it or leave it out:

```powershell
cd C:Users<you>OneDriveDesktopatartupContent-Intellignce-Startup
npm run trends:scan '--' --industry dermatologist --city "Kolkata, West Bengal" --name "Glow Skin Clinic"
npm run trends:scan --industry dermatologist --city "Kolkata, West Bengal"   # also works
```

## Limitations and next steps

- Scraped HTML (trends24, YouTube, best-hashtags) can change without notice; each adapter
  degrades to an error row, and the parsers are covered by fixtures so breakage is quick to fix.
  Prefer the official routes in production: YouTube Data API key, Instagram Graph API, Reddit OAuth.
- No historical series yet: momentum is a snapshot. Storing signals per scan (or daily per city)
  would give true growth rates and feed the existing `Trend` model and the performance loop.
- Video formats are matched (reel beats, meme formats) but the pipeline renders image posts;
  video rendering reuses the same `scenes[]` storyboard later.
- With no LLM key, copy and matching come from the deterministic playbooks; a free Gemini key
  (or any provider) gives model-written angles and captions without code changes.
