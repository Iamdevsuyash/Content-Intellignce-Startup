# Sitare — Feature Reference

> **MVP scope:** `main` ships `/onboarding`, `/settings`, `/assets`, `/ideas`, `/generator` and `/editor`. `/retention`
> and publishing are built on `main` but off behind their flags. This tree also turns on `/trends` (flag `trends`, with
> the live trend pipeline) and carries `/coworker`, `/customers`, `/appointments`, `/stock` and `/plan`, gated by plan
> (`src/lib/plans.ts`). The Overview, Analytics, Predict, Competitors, Calendar and Strategist routes below live on
> `feature/*` branches; see [MVP_SCOPE.md](../MVP_SCOPE.md).
> Retention and the video editor are described in their plans ([RETENTION](../plans/RETENTION.md), [VIDEO_EDITOR](../plans/VIDEO_EDITOR.md)), not in this page.

Route-by-route description of what was built, the data it uses, and the AI endpoints it calls. All routes work in Demo Mode without a database or API key.

## `/` — Landing page
Nav (anchors + Sign in / Try Demo → `/demo`), hero with the tagline *Know What Content Will Work Before You Post.*, six question→feature cards, three-step "How it works", ten target-industry tiles, a dashboard preview rendered from the real demo dataset (stat tiles, AI insight, best posts, Recharts reach/engagement chart), proof strip, final CTA, footer. Components in `src/components/landing/*`.

## `/demo`
Route handler that sets the `sitare_mode=demo` cookie and redirects to `/dashboard`. No login.

## `/dashboard` — Overview
- Range selector: 7d / 30d / 90d / 6 months (computed client-side from the full metrics array with the pure aggregate helpers).
- Stat cards: Total Reach, Engagement Rate, Follower Growth, Content Performance Score — each with delta vs previous period and a sparkline.
- Growth charts: reach + engagement area chart, followers line chart.
- Best performing posts (top 5 by score) linking to `/analytics?post=<id>`.
- AI Content Score (ring + strengths/weaknesses), AI insights and recommended actions. Initial data is derived on the server (`deriveInsights`, `deriveActions`); the client then calls `GET /api/ai/analyze` and shows an `AIMetaBadge` (live vs offline).
- Content mix donut (category share) and best-time-to-post hourly bars.

## `/analytics` — Content Analytics
- Table of all 50 posts: thumbnail, title, platform, format, category, date, reach, likes, comments, shares, saves, engagement rate, performance score.
- Search (title/hashtag), platform/format/category filters, date chips, sortable columns, totals row, empty state.
- Charts: reach by category, engagement by format, performance over time, weekday performance.
- Row click → detail sheet with "Analyze with AI" (`POST /api/ai/analyze-post`): verdict, why it worked, what to improve, repurpose ideas.

## `/ideas` — Content Ideas
- Trend-backed ideas scored server-side with `computePerformanceScore`.
- AI recommendations grouped by trend from `POST /api/ai/trends` (title, hook, format, why now) with regenerate.
- Filters by format, search; actions: *Script it* → `/generator?topic=&contentType=`, *Predict* → `/predict?idea=&format=`, *Add to calendar* → `POST /api/calendar`.

## `/trends` — Trend Discovery
- Summary chips per label (Exploding / Early Opportunity / Growing / Rising) that filter the grid; type filters (Topics, Hashtags, Reel formats, Industry, Seasonal); sort by opportunity, trend score, growth or lowest competition.
- Opportunity map: scatter of competition × growth, bubble = volume, coloured by label.
- Trend cards with 12-week sparkline and animated meters for Trend Score, Growth Rate, Competition, Industry Relevance, Opportunity Score; platforms, peak window, related hashtags.
- Detail sheet (also opened by `?trend=<id>`) auto-loads AI content ideas (`POST /api/ai/trends {trendIds}`) with Script it / Predict / Add to calendar actions.
- "Generate ideas for top 5" panel.
- **Live trends for your business** (`src/components/trends/live-trends.tsx`, the live trend pipeline; see [TREND_PIPELINE.md](TREND_PIPELINE.md)): *Scan live trends* runs `POST /api/trends/scan` and polls it; shows what is trending around the business with per-source health chips (Google Trends, Google search, news, YouTube Shorts, weather/AQI, festivals, and opt-in sources), ranked trends with their safety verdict, and matched ideas for this business. *Create post from this trend* starts `POST /api/trends/generate` and opens the Generator (`/generator?tab=post`), which shows the running job; *Hide this suggestion* records a dismissal (`POST /api/trends/feedback`).
- **Confirm your area** banner while the service area seeded at onboarding (PIN code and city) is unconfirmed; confirming saves it through `PUT /api/workspace/location`.

## `/predict` — Content Performance Predictor
- Form: idea, optional hook, platform, format, category (auto-detect), posting hour slider, weekday. Prefills from `?idea=&format=` and auto-runs.
- Live instant score while typing (client-side heuristic, deferred/debounced).
- Results: score ring + grade, expected reach (low–mid–high), expected engagement, virality probability; seven-factor breakdown with weight, explanation and suggestion; radar chart; matched trends; AI narrative (summary, improved hook with "Use this hook", improvements, risks) from `POST /api/ai/predict`.
- Actions: Script this idea, Add to calendar. Empty state offers three example ideas.

## `/competitors` — Competitor Intelligence
- Add competitor dialog (`POST /api/competitors`) — profiles are synthesised deterministically from the handle until platform APIs are connected; remove with confirmation.
- Competitor cards: followers, posts/week, engagement, avg reach, trend adoption, top topics, 26-week follower sparkline.
- Comparison: grouped bars (engagement rate, cadence), follower growth multi-line (You vs competitors), format-mix radar for selected competitors, popular topics.
- Drill-down sheet: best performing content, category mix, posting frequency, growth pattern.
- AI content gap analysis (`GET /api/ai/competitors`): summary, your position, gaps with opportunity level and suggested content, threats, advantages, recommendations.

## `/calendar` — AI Content Calendar
- Month and week views anchored on the demo date (September 2026), prev/next/today.
- Items as chips with platform icon and status colour; native HTML5 drag-and-drop between days persists via `POST /api/calendar`.
- Editor sheet: title, date, time, platform, format, category, status (Idea → Draft → Ready → Scheduled → Published, with "Advance status"), notes, predicted score; save/delete. Click an empty day or "Add idea" to create.
- Status summary strip (click to filter), platform/status filters, localStorage mirror so the demo persists across reloads.
- **Generate Monthly Content Strategy** (`POST /api/ai/strategy`, also opened by `?generate=1`): options (start date, days, posts/week, goals, platforms) → theme, pillars, weekly cadence, week-grouped plan with hooks and predicted scores → "Add all to calendar".

## `/generator` — AI Content Generator
- **Create Post** (the default screen, built for owners who have never used a tool like this): *Image post* (1080×1350) or *Short video* (15–30 s, 1080×1920; the switch is not shown without a video renderer), one question (what the post is about), one row of tap-to-fill ideas (in season, the business's own services, kinds of post), an optional photo strip, and offer/language/tone/platform folded under *More options*. Starts `POST /api/generations` and polls `GET /api/generations/[id]` every 1.5 s, showing one progress bar and the step it is on. One screen at a time (form → post); each change of screen is a history entry (`?post=<id>`), so Back returns to the form and a refresh stays on the post. Reel and video ideas open it with *Short video* selected when videos can be rendered.
- Videos play in a 9:16 preview (muted autoplay with controls) and download as MP4, narrated when a TTS provider is set up, with a WebVTT subtitles download; *Change the words* edits the opening line, each scene's line and the closing line; *Your posts* tiles show a frame of the video with a *Video* badge.
- Result: feed-style preview of the branded 1080×1350 post with caption and hashtags; quality verdict in plain words (*Let Sitare try to fix it* regenerates from the stage QC blamed); Download, Copy caption, Share on phones.
- Changes create a new version (`POST /api/generations/[id]/regenerate`): *Change the words* (same image), *Different picture*, *New design*, *Write it again*, each with an optional note. Version pills per post; *Your posts* gallery; *How this post was made* shows the photo choice, every QC check, per-stage provider/model/time and cost.
- **Reel script** tool (`/generator?view=script`, a quiet link at the bottom of Create Post; reel and text ideas open it directly when videos can't be rendered): the original workbench below.
- Inputs: industry, platform, content type, target audience, tone, optional topic (prefilled from `?topic=&contentType=`).
- Output (`POST /api/ai/generate`): hook (+ alternative hooks to swap in), content idea, reel script, scene breakdown table, caption, hashtags, CTA, predicted score. Copy buttons, copy all, regenerate, predict, add to calendar; session history.
- Optimize tab (`POST /api/ai/optimize`): paste content + goal → optimized version, changes (what/why), hook options, hashtags, score before → after.

## `/coworker` — Business Co-worker
- The brief is built the first time the page asks for it (`GET /api/coworker/brief`) and rebuilt with Refresh.
- Brief: summary, trends coming in the field (with sources when web search is configured), pre-packed products worth stocking, competitive moves with priorities (tick off as done), a Mon–Sat plan, post ideas (open the Generator) and customer-tip ideas (open Customers). Refresh rebuilds it.
- Chat about trends, stock, competitors, pricing or customer messages; replies cite web sources when used.

## `/customers` — Customers / Patients
- Customer list with consent status and unread counts; add with recorded consent; private notes for personalisation.
- Send AI-drafted (reviewed) tips, reminders, notes and — for clinics — structured prescriptions with the doctor's registration number. After sending: WhatsApp / SMS / email links to notify them.
- "Send to all" broadcast (consented only, optional tag filter); assistant settings (on/off, name, greeting, rules); rotate a link; withdraw consent; delete (erases data).
- Each customer's private page `/c/<token>` (public, token-authenticated, `noindex`): their prescriptions, tips and reminders in the business's colours, and a chat with the business's assistant.

## `/appointments` — Appointments
- KPI tiles: today, no-show rate (30 days), reminders needed in 48 h, follow-ups due.
- Day-grouped list with status picker and one-tap **Remind** (opens WhatsApp with a prefilled message; marked "Reminded"). "Did they come?" prompt for past open visits. Follow-ups due with **Invite**. New appointment dialog.

## `/stock` — Stock & Margins (Pharmacy Stock for clinics)
- KPI tiles: profit per month, "you could save" by switching suppliers, reorder count, expiring items.
- Item table with best buy, true margin, monthly profit, stock/expiry flags and verdict; expand for the supplier comparison, add quotes, update stock and sales. One WhatsApp order button per best supplier for items to reorder.

## `/plan` — Plans
- Three plan cards per segment with included features; `?feature=` highlights the plan that unlocks it. Locked sidebar items and gated pages link here.

## `/admin/trends/sources` — Trend source reliability
- For `TREND_ADMIN_EMAILS` (any signed-in user in development): per source and area ok / empty / error / 429 rates, latency, item counts against the 7-day median, freshness, agreement and lead-lag between sources, the feedback funnel, weight against prior with history, drift and suggested alerts. The same report: `npm run trends:report`.

## `/strategist` — Sitare AI Strategist
- Chat UI with markdown rendering (safe React renderer), typing indicator, suggestion chips for the core questions, `?q=` auto-send, localStorage-persisted conversation, New chat.
- Context panel with 30-day stats and top trend; every reply shows the provider badge. Backed by `POST /api/ai/chat`.

## `/settings`
- Workspace profile (read-only in demo).
- **AI Provider**: choose auto / Claude / OpenAI / Gemini / mock, model, API key(s) (comma-separated pool for rotation), base URL; saved in the browser and sent per request; "Test connection"; live view of the server-side configuration (`GET /api/ai/config`, keys masked).
- **Service area** (live trends): PIN code, city, locality, customer languages and radius; shows whether it is confirmed (`GET|PUT /api/workspace/location`).
- Data: dataset summary and "Reset local data" (dialog-confirmed).
- Appearance: dark/light toggle (dark default).

## API summary

| Route | Method | Body (Zod-validated) | Returns |
|---|---|---|---|
| `/api/ai/analyze` | GET/POST | — | ContentAnalysis |
| `/api/ai/analyze-post` | POST | `{postId}` | PostAnalysis |
| `/api/ai/trends` | POST | `{trendIds?}` | TrendDiscovery |
| `/api/ai/generate` | POST | GenerateInput | GeneratedContent |
| `/api/ai/predict` | POST | PredictInput | `{score: ScoreResult, narrative}` |
| `/api/ai/competitors` | GET/POST | — | CompetitorAnalysis |
| `/api/ai/strategy` | POST | StrategyInput | StrategyPlan |
| `/api/ai/optimize` | POST | `{content, platform, goal}` | OptimizedContent |
| `/api/ai/chat` | POST | `{messages}` | markdown string |
| `/api/ai/config` | GET/POST | — | config description / connection test |
| `/api/calendar` | GET/POST/DELETE | CalendarItem \| CalendarItem[] / `{id}` | items |
| `/api/competitors` | GET/POST/DELETE | add input / `{id}` | competitors |
| `/api/generations` | GET/POST | — / `{format?, topic, platform?, tone?, notes?, assetIds?, trend?}` | ContentGeneration[] / queued ContentGeneration (202) |
| `/api/generations/[id]` | GET | — | ContentGeneration (poll) |
| `/api/generations/[id]/regenerate` | POST | `{fromStage?, feedback?, edits?, differentPhoto?}` | new version (202) |
| `/api/trends/scan` | GET/POST | — / `{force?}` | latest TrendScan / scan (202) |
| `/api/trends/generate` | POST | `{scanId, trendId, platform?, notes?}` | queued ContentGeneration (202) |
| `/api/trends/feedback` | POST | `{scanId, events[]}` | logged events |
| `/api/workspace/location` | GET/PUT | — / service area | `{location, confirmed}` |
| `/api/coworker/brief`, `/api/coworker/chat` | GET/POST | — / `{messages, web?}` | CoworkerBrief / `{reply, sources}` |
| `/api/customers/*`, `/api/assistant/settings`, `/api/portal/[token]` | various | see [API.md](API.md) | customers, messages, portal |
| `/api/plan`, `/api/stock/*`, `/api/appointments/*` | various | see [API.md](API.md) | plans, stock analyses, appointments |

Every AI response is `{ data, meta: { provider, model, mock, latencyMs, fallbackReason? } }`. Provider overrides travel in the `x-sitare-ai-*` headers.
