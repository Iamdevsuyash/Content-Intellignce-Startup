# Limitations and roadmap

An honest map of what is real, what is simulated, and what should come next. Updated 2026-10-09.

`main` ships the MVP loop only: Business Profile, Brand Assets, Content Ideas and the AI Generator. The Overview, Analytics, Trends, Predict, Competitors, Calendar and Strategist modules are built and live on `feature/*` branches (see [MVP_SCOPE.md](MVP_SCOPE.md)); the rows about them below describe those branches.

## What is real today

| Capability | Status |
|---|---|
| Sign-up / sign-in (Supabase Auth, email + password), onboarding, workspaces with Owner / Member / Viewer roles, workspace switcher | Real; database rows protected by row-level security policies |
| Business & brand profile (services, audience, goals, USP, tone, language, fonts, colours, guidelines, logo) | Real, stored on `Workspace` |
| Brand asset upload with metadata, private storage, access checked per workspace | Real (Supabase Storage, or local disk in development) |
| Image posts: script → storyboard → asset selection → image generation → composition → quality check | Real end to end; live runs on Gemini + Cloudflare FLUX.2 klein |
| Short videos (15–30 s, 1080×1920): per-scene pictures with camera motion, typeset lines, closing brand card, voiceover, WebVTT subtitles | Real; rendered by ffmpeg or Shotstack; narration by Gemini TTS |
| Versioning and partial regeneration (change the words, different picture, new design, write again) | Real; source versions are never modified |
| Quality control (measured checks + LLM copy review + vision review of generated pictures and composed frames) routed back to the stage at fault | Real |
| Cost and provider tracking per stage | Real; list prices in `src/lib/ai/pricing.ts` (models without a published price count as $0) |
| Provider-agnostic LLM, image and speech layers with key rotation, per-key per-model quotas and model chains | Real (Claude, OpenAI, Gemini; Cloudflare Workers AI; Gemini TTS) |
| Live trends in Content Ideas (Google Trends RSS, GDELT, Calendarific) matched to each business by one LLM call | Real; runs on Vercel Cron |
| Analytics computations, performance predictor, calendar, competitors, strategist (`feature/*` branches) | Real code over the seeded demo dataset; predictor weights are editorial, not learned |

## What is simulated

| Area | How it is simulated | Path to real |
|---|---|---|
| Account analytics (posts, reach, engagement) | Deterministic generator with realistic multipliers | Instagram/Facebook Graph API + YouTube Analytics ingestion (see DATA_SOURCES.md) |
| Competitor profiles | Seeded for the five demo clinics; synthesised deterministically for user-added handles | YouTube Data API v3, Instagram Business Discovery, third-party trackers |
| Seeded trends | The demo workspace's 12 hand-curated trends with synthetic 12-week curves sit next to the live ones | Trend competition scores need a measured source (Hashtag Search); cross-workspace aggregates |
| AI output without a key | Deterministic, data-derived mock per service and per pipeline stage; a gradient placeholder for pictures | Configure a provider; the mock remains as the fallback |
| Demo workspace | Read-only; nothing can be generated without signing in | — |

## Known limitations

- **Publishing is built but not proven live (flags `publishing` and `performance`, on in `main`).** Posts and videos can be published now or scheduled through an aggregator (Ayrshare), and a cron reads their numbers back into recommendations. The Ayrshare adapter follows its documented API and is tested against stubbed responses only; it has not been run against a real account, and the Publish panel and Settings card have been type-checked, linted and built but not exercised in a browser. Publishing needs Supabase storage (the platform downloads the file from a signed URL). Direct Instagram (Meta Graph API) and YouTube (Data API v3) adapters exist behind the same interface (`PUBLISH_PROVIDER=meta|youtube|direct`, OAuth connect in Settings, encrypted tokens), but they are tested against stubbed responses only and have **never been run against a live account**. They need each platform's review before real businesses can connect (Meta App Review and business verification; Google OAuth verification plus the API compliance audit, without which uploads stay private), Instagram's API cannot schedule posts, and YouTube uploads are limited by quota (about six a day by default). TikTok is not built. Ayrshare stays the default. See docs/CONFIGURATION.md.
- **The learning loop is light.** Real posts feed `accountSignals` (small samples are pulled toward average), the Ideas page says what the account's own posts show once there are 3+ in a category, and the AI context names the weakest posts. The prediction made at publish time (the raw heuristic score) is stored next to the outcome (the sync reports the mean gap), and from 8 published posts with results a per-workspace calibration (recency-weighted bias and slope, shrunk toward "no change" and clamped, `src/lib/scoring/calibration.ts`) nudges the score the UI and the AI context show; below that, scores are exactly the editorial ones. What is not done: the factor weights themselves are not refitted (they stay the editorial prior), nothing is fitted per industry across workspaces, and the correction is a single bias and slope, not per factor or per platform.
- **Music is generated, not curated.** Background music comes from an AI music provider (ElevenLabs Music) behind `src/lib/ai/music`, one track per tone and length, cached. It needs an API key and a plan whose terms cover your use; there is no hand-picked track library. 
- **Free-tier quotas.** Gemini's free tier allows about 20 requests per Flash model and 500 per Flash-Lite model a day per project, and 10 TTS requests per model (about 2 narrated videos). Calls rotate across keys and fall back through a model chain, but steady use needs a paid key. Cloudflare's free allocation is ~60 images a day per account.
- **Videos need a renderer.** ffmpeg on the server, or Shotstack with Supabase storage on serverless hosts (Vercel has no ffmpeg). A video takes ~1–3 minutes.
- **Quota and key-pool state is per process.** Fine for one instance; multi-instance deployments would need a shared store.
- **No job queue.** Generations run with Next.js `after()` and client polling; a stalled job is marked failed after 10 minutes.
- **Workspace AI keys: narrow scope.** An Owner can store a Claude, OpenAI or Gemini key per workspace (encrypted, write-only; Settings → AI provider), and it replaces keys held in browsers. What is still open: the migration `20261014100000_add_workspace_ai_secrets` must be applied and `AI_SECRETS_KEY` set before it works on a deployment; a key is used as stored (no per-key spend limit, no usage per workspace, no audit log of who changed it); a stored key cannot carry its own base URL (gateways come from the server's `*_BASE_URL`); rotating `AI_SECRETS_KEY` makes stored keys unreadable until entered again; and browser headers (`x-sitare-ai-*`) still work for demo and for providers without a workspace key, and override a workspace key in development or with `AI_ALLOW_BROWSER_KEYS=true`. Also, a request's `x-sitare-ai-base-url` still redirects the *server environment's* key if one is used (no workspace key); restrict or drop that header before opening the demo to untrusted users. The background jobs that run without a signed-in request (cron) use the environment only.
- **Video clips are basic.** Clips play from their start, muted and centre-cropped to 9:16 (footage wider than about 4:3 is not offered), and hold their last frame if shorter than the scene. HDR and 10-bit phone footage is not tone-mapped and may look flat. Only the ffmpeg path has been tested end to end; the Shotstack clip instructions are built and unit-tested but not run against the live service. Supabase's free plan limits an object to 50 MB (the app allows 100 MB). Without ffprobe on the host (Vercel), the browser's own measurements and poster frame are used, so a clip the browser cannot decode (e.g. HEVC in Chrome) cannot be uploaded there.
- **Vision review is advisory for composed frames.** Generated pictures are reviewed and redrawn; composed frames (text over a face, awkward crops, hard-to-read text) are reviewed too but only produce warnings. The closing card and business photos on their own are not reviewed.
- **Hindi interface is partial, and the newest Hindi is unreviewed.** Onboarding, sign-in, navigation, Create a post (the form, progress, result, change/edit panels and "Your posts" history), Patient Follow-ups (page body, tabs, dialogs, empty states, toasts), Ideas (cards, filters, badges), Brand Assets, the landing page, Settings → Contact, hours & doctors and the Ideas "in season" strip are in Hindi and English (`src/lib/i18n`). Still English: the rest of Settings, the Reel-script tab, the Publish panel and Connections card, and anything the server or the AI writes (quality-check labels and details, "why this picture" notes, Ideas "why" text, API and CSV-import error messages, the landing page's browser title and description, the demo business's sample data). **The Hindi for retention, post, ideas, assets and landing was written by an AI assistant and has not been reviewed by a native speaker**; they are listed in `HI_NEEDS_NATIVE_REVIEW` in `src/lib/i18n/messages/hi.ts` and need a review before customers see them. Hindi text on posts is typeset correctly (sharp/Pango); Satori cannot shape Devanagari.
- **Clinic advertising rules are a heuristic check that only warns.** Wording patterns drawn from the NMC notice of 06/10/2026 (English and Hindi) flag risky copy in quality check; they miss wording, can flag harmless uses, and are not legal advice.
- **Posts and videos by registered doctors carry a facts strip** (name, qualification, registration number, contact, "AI-generated") when the workspace has a ruleset or contact details. On a post it sits under the image. On a video the "AI-generated" mark is on screen throughout, and the doctor/contact strip appears over the closing card (about 3 s), so the doctor's identity is not on screen during the earlier scenes. The strip wraps a long doctor line onto a second row, and it has been verified with real ffmpeg renders but not on a phone screen or through the Shotstack renderer (its edit is unit-tested only). Quality check warns when the ruleset needs either element and the video lacks it.
- **Predictor is heuristic** (`feature/predict`). Directionally right and explainable, but not trained on outcomes yet.
- **Not visually regression-tested.** Verification covers typecheck, lint, unit and offline end-to-end tests, builds and live runs, not screenshots.

## Roadmap

### Next — finish the MVP output
- Server-side per-workspace AI secrets.

### Milestone 1 — Publishing and real data for one account
- ✅ Publishing through an aggregator behind a provider interface, scheduling, per-post insights into `Post` (branch `feature/publishing`).
- ✅ Direct Instagram (Graph API, images and Reels) and YouTube (Shorts, resumable upload) adapters with OAuth, token refresh and encrypted tokens behind the same interface (stubbed-`fetch` tests only).
- Verify the Ayrshare, Meta and YouTube adapters against real accounts (Reels/Shorts metrics, watch-time units); get Meta App Review and Google OAuth verification and audit; Facebook Pages through the Graph API.
- ✅ Daily account-level snapshots into `DailyMetric` (insights are only available for ~90 days, so backfill early): the insights cron also upserts one row per workspace per UTC day through the provider interface (`fetchAccountInsights`, `src/lib/publish/snapshots.ts`), and `/api/cron/insights/sync?backfill=1[&days=N][&workspaceId=…]` backfills as far as the provider goes (never past 90 days). `DailyMetric` has no platform column, so a row is the total across the workspace's platforms; per-platform rows need a schema change. The Ayrshare adapter only reports the account as it is now (today's row), is unverified against a live account, and so cannot backfill history; the history builds up day by day from the first run.

### Milestone 2 — Learning loop
- ✅ Prediction stored with each publication and compared with the outcome; real posts feed account signals, Ideas and the AI context.
- ✅ Per-workspace predictor calibration from outcomes: recency-weighted, shrunk toward the editorial prior, off below 8 posts, and exposed on `ScoreResult.calibration`, the AI context (`PREDICTOR CALIBRATION`) and `describeCalibration`. The Predict UI (branch `feature/predict`) can show it.
- Fit predictor factor weights per industry from outcomes across workspaces (keep the explainable factor output); feed "what worked" into the script stage prompt.

### Milestone 3 — Competitor and trend intelligence
- Competitor tracking via YouTube Data API and Instagram Business Discovery; scheduled refresh.
- Hashtag Search for competition scores; cross-workspace anonymised aggregates as Sitare's own trend index.

### Milestone 4 — Richer creation
- An AI clip for one hero shot behind a video-generation abstraction.
- Canva (or Creatomate) adapter for editable designs; more layouts, transitions and text animations.
- Merge the optional modules back into `main` as the MVP loop matures.

### Product polish
- Deleting posts, image-level before/after compare, UI translation (Hindi first), streaming chat for the Strategist.
