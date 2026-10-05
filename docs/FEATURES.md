# Sitare — Feature Reference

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
- Inputs: industry, platform, content type, target audience, tone, optional topic (prefilled from `?topic=&contentType=`).
- Output (`POST /api/ai/generate`): hook (+ alternative hooks to swap in), content idea, reel script, scene breakdown table, caption, hashtags, CTA, predicted score. Copy buttons, copy all, regenerate, predict, add to calendar; session history.
- Optimize tab (`POST /api/ai/optimize`): paste content + goal → optimized version, changes (what/why), hook options, hashtags, score before → after.

- **Branded post** tab (`?tab=post`): topic, platform, tone, direction and an optional photo → background pipeline (copy, layout, photo choice or AI visual, brand composition, quality check) with live progress → 1080×1350 PNG, caption and hashtags, quality report, download, regenerate from any stage with feedback. Backed by `/api/generations`.

## `/coworker` — Business Co-worker
- Built automatically when a business registers (new owners land here with a welcome note).
- Brief: summary, trends coming in the field (with sources when web search is configured), pre-packed products worth stocking, competitive moves with priorities (tick off as done), a Mon–Sat plan, post ideas (open the Generator) and customer-tip ideas (open Customers). Refresh rebuilds it.
- Chat about trends, stock, competitors, pricing or customer messages; replies cite web sources when used.

## `/customers` — Customers / Patients
- Customer list with consent status and unread counts; add with recorded consent; private notes for personalisation.
- Send AI-drafted (reviewed) tips, reminders, notes and — for clinics — structured prescriptions with the doctor's registration number. After sending: WhatsApp / SMS / email links to notify them.
- "Send to all" broadcast (consented only, optional tag filter); assistant settings (on/off, name, greeting, rules); rotate a link; withdraw consent; delete (erases data).
- Each customer's private page `/c/<token>`: their prescriptions, tips and reminders in the business's colours, and a chat with the business's assistant.

## `/appointments` — Appointments
- KPI tiles: today, no-show rate (30 days), reminders needed in 48 h, follow-ups due.
- Day-grouped list with status picker and one-tap **Remind** (opens WhatsApp with a prefilled message; marked "Reminded"). "Did they come?" prompt for past open visits. Follow-ups due with **Invite**. New appointment dialog.

## `/stock` — Stock & Margins (Pharmacy Stock for clinics)
- KPI tiles: profit per month, "you could save" by switching suppliers, reorder count, expiring items.
- Item table with best buy, true margin, monthly profit, stock/expiry flags and verdict; expand for the supplier comparison, add quotes, update stock and sales. One WhatsApp order button per best supplier for items to reorder.

## `/plan` — Plans
- Three plan cards per segment with included features; `?feature=` highlights the plan that unlocks it. Locked sidebar items and gated pages link here.

## `/strategist` — Sitare AI Strategist
- Chat UI with markdown rendering (safe React renderer), typing indicator, suggestion chips for the core questions, `?q=` auto-send, localStorage-persisted conversation, New chat.
- Context panel with 30-day stats and top trend; every reply shows the provider badge. Backed by `POST /api/ai/chat`.

## `/settings`
- Workspace profile (read-only in demo).
- **AI Provider**: choose auto / Claude / OpenAI / Gemini / mock, model, API key(s) (comma-separated pool for rotation), base URL; saved in the browser and sent per request; "Test connection"; live view of the server-side configuration (`GET /api/ai/config`, keys masked).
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

Every AI response is `{ data, meta: { provider, model, mock, latencyMs, fallbackReason? } }`. Provider overrides travel in the `x-sitare-ai-*` headers.
