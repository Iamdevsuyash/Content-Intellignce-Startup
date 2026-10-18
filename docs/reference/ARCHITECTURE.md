# Sitare — Architecture

## Request flow

```
Browser ── page (RSC) ──► getRepository() ──► StaticRepository | PrismaRepository
   │                                              (demo dataset)      (PostgreSQL)
   │
   └── client component ──► /api/ai/<service> ──► withAI()
                               │                    ├─ loadWorkspaceContext()  (repository)
                               │                    ├─ resolveAIOverrides()    (headers > workspace key > env)
                               │                    └─ service(ctx, input, overrides)
                               │                          └─ runAITask()
                               │                               ├─ resolveProviderConfig()  env / headers / key pool
                               │                               ├─ provider.complete()      anthropic | openai | gemini
                               │                               ├─ parseJsonWith(zodSchema)
                               │                               └─ mock() fallback (deterministic)
                               └── { data, meta: { provider, model, mock, latencyMs } }
```

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Domain types | `src/lib/types.ts` | Platform-agnostic entities and display metadata |
| Demo data | `src/lib/demo/seed.ts` | Deterministic dataset generator (seeded PRNG) |
| Data access | `src/lib/data/*` | `Repository` interface; static + Prisma implementations, chosen by `DATABASE_URL` |
| Analytics | `src/lib/analytics/aggregate.ts` | Pure functions: summary KPIs, time series, breakdowns, derived insights/actions |
| Scoring | `src/lib/scoring/performance-score.ts` | Explainable 0–100 heuristic with factor breakdown |
| AI | `src/lib/ai/*` | Provider abstraction, key rotation, JSON validation, 9 services with mock fallbacks |
| Generation pipeline | `src/lib/pipeline/*` | Stages, orchestrator and composer for image posts and short videos |
| Video rendering | `src/lib/video/*` | Provider-neutral `VideoTimeline` → MP4; ffmpeg (local) and Shotstack (hosted) renderers; WebVTT subtitles |
| Speech and music | `src/lib/ai/speech/*`, `src/lib/ai/music/*`, `src/lib/audio/*` | Text-to-speech (Gemini) and background-music (ElevenLabs) abstractions, and PCM/WAV helpers for the narration track and the ducked music bed |
| Live trend pipeline | `src/lib/trend-intel/*` | On-demand, per-business trend scans: sources, ranking, safety, matching, learning loop (see [TREND_PIPELINE.md](TREND_PIPELINE.md)) |
| Trend fetcher | `src/lib/trends/*` | Cron-driven global trend signals that become live `Trend` rows for Content Ideas |
| Co-worker and customers | `src/lib/coworker/*`, `src/lib/customers/*`, `src/lib/web/*` | Owner's brief and chat; customer/patient portal and assistant; web search abstraction |
| Plans, stock, appointments | `src/lib/plans.ts`, `src/lib/stock/*`, `src/lib/appointments/*` | Plan/segment feature gating, margin engine, appointment reminders |
| API | `src/app/api/*` | Zod-validated route handlers; `withAI()` wrapper |
| UI | `src/app/(app)/*`, `src/components/*` | Server pages → client components; shared design-system components |

## Key design decisions

- **Provider-agnostic AI.** No SDK lock-in: each provider is a ~60-line `fetch` adapter behind a common `AIProvider` interface. Model and key come from request headers (demo/dev), the workspace's stored key, env, or a rotating key pool. Every service degrades to a deterministic mock so the product is always demoable.
- **Explainable prediction.** The score is a weighted sum of seven named factors, each with an explanation and suggestion. LLM output only *narrates* and proposes edits; it never decides the number.
- **Deterministic demo.** All demo data derives from fixed seeds and a fixed "today" (2026-09-03), so server and client render identical charts and screenshots are reproducible.
- **Repository boundary.** Pages never import Prisma directly. Swapping the demo dataset for PostgreSQL (or a live ingestion pipeline) is confined to `src/lib/data`.
- **Auth and workspaces.** Supabase Auth (email + password) signs users in (for development without Supabase, `LOCAL_AUTH` keeps email/password accounts in `.data/local-auth.json` with a signed cookie, `src/lib/auth/local.ts`; not a production auth system); `getCurrentUser()` syncs them into the `User` table, onboarding creates a workspace, and memberships carry a role (Owner / Member / Viewer). API routes resolve the active workspace from the session (`src/lib/api.ts`) and the database has row-level security policies.
- **Demo Mode.** `/demo` sets a cookie and lands on the app home (`HOME_PATH`, `/generator` on `main`) with read-only access to the seeded demo workspace; writes and generations require sign-in. The shell shows a "Demo mode" badge.

## Business details, languages and clinic rules

- **Onboarding** (`/onboarding`, `src/lib/onboarding`): a resumable five-step flow (business, offering, contact, doctors for healthcare, look and feel) that saves each step to `Workspace.details`/`brand` through the repository and finishes with a first post. Validation (`steps.ts`) and persistence (`apply.ts`) are pure and unit-tested; the screens are in `src/components/onboarding`. The same fields are edited later in Settings → Contact, hours & doctors. The contact step's PIN code and city also seed an unconfirmed `WorkspaceLocation` for local trends (see *Live trend pipeline* below); it never blocks onboarding.
- **Vertical packs** (`src/lib/verticals`): industry-level suggestions (services, post types, seasons, photo checklist, hidden categories). Skin & Hair and General Physician have packs; other industries get a generic one.
- **Languages**: interface language is a cookie (`src/lib/i18n`, English source catalog, Hindi typed against it; sections whose Hindi is unreviewed are listed in `HI_NEEDS_NATIVE_REVIEW`); content language is the workspace's `brand.language` (overridable per post). The script and video-script prompts carry a Hindi contract (Devanagari, spoken register, respectful *aap*).
- **Hindi on images**: Satori cannot shape Devanagari, so text zones with Indic or Arabic script are typeset by sharp/Pango (`compose/shaped-text.ts`) and placed as pictures; measured line counts feed the layout through a `TextMeter`. Latin zones are unchanged.
- **Compliance** (`src/lib/compliance`): a ruleset (`nmc-india`) gives generation prompts their rules, quality check its warnings, and the composer its facts strip (`compose/footer.ts`): under an image post, and on a video as `VideoTimeline.layers` (`compose/footer-layers.ts`: the AI mark throughout, the doctor/contact strip over the closing card) that both renderers draw. Facts on posts and videos come from structured profile data, never from a model.
- **Workspace look and feel** (`src/lib/theme`, `src/components/theme`): the app is themed per business. `brand-theme.ts` turns the business's colours (else its kind of business's default) into an OKLCH override stylesheet for light and dark; the primary is nudged until text on it, and it as text, meets WCAG 4.5:1, and only validated hex values ever reach the CSS. `(app)/layout.tsx` injects it with `BrandTheme` and sets light/dark before first paint (cookie `sitare-theme`, else the vertical pack's `defaultTheme`: light for clinics). `identity.ts` gives the shell the business's name, mark (uploaded logo, else initials), kind of business, owner title ("Dr."), navigation vocabulary from the pack ("Clinic photos", "Clinic profile") and profile gaps; the sidebar, top bar, phone bottom navigation and the home welcome header read it. Sitare appears as "Powered by". Onboarding previews the chosen palette live.

## Content generation pipeline

Two formats run on the same stages: a branded 1080×1350 image post and a 15–30 s 1080×1920 short
video (`ContentGeneration.format`). See `docs/research/GENERATION_TOOLING.md` for the tool choices
and `docs/plans/VIDEO_PIPELINE.md` for the video path.

```
Generator UI ──POST──► create ContentGeneration (queued) ──► after(): run stages ──► update row per stage
     │                                                          script → storyboard → asset_selection
     └── poll GET status ◄──────────────────────────────────── → image_generation → composition → quality_check
```

- Business context comes from the workspace brand profile (`Workspace.brand`) plus the existing account summary.
- Stages live in `src/lib/pipeline/` as plain async functions returning schema-valid output plus provider metadata. `script` writes the copy (headline, supporting line, CTA, caption, hashtags, alt text); `storyboard` picks a layout template and plans the visual, while the on-image text is copied from the script in code so the typeset words are always the approved copy. `asset_selection` prefers the business's own uploads: rules filter by type and resolution and score the rest, the LLM chooses from a short list or decides to generate, and an asset the business picked is always used.
- Image providers sit behind an image-provider interface (`src/lib/ai/image/`), like the LLM providers. Implemented: Cloudflare Workers AI (FLUX.2 klein, free tier), a Hugging Face Space (FLUX.1-schnell over Gradio; works without a token within a small quota, WebP converted to PNG) and an offline mock. Gemini and OpenAI can be added as adapters without changing callers.
- `image_generation` draws a background only for scenes no business photo could fill, at the template's image-slot size. A vision-capable LLM reviews each drawn image (`stages/image-review.ts`) for stray or garbled lettering, malformed people or objects, and fit with the planned scene; a rejected image is redrawn with a corrected prompt, at most three times, and the best one is kept with its review.
- `composition` ends with a second vision check, on the *composed* frames (`stages/frame-review.ts`): the picture with the typeset text on top, all frames of a post or video in one request (video scenes are rebuilt from their background and overlay with sharp, so it needs no ffmpeg and works on hosted renderers). It looks for text over a face or the main subject, a subject cut off by the frame and text that is hard to read. The verdict is stored on the composition output (`frameReview`) and quality check shows each finding as a **warning** (`frame_review`), never a failure: a small model can be wrong, and acting on it would mean a whole new render. No vision model (mock, outage) means no review and no check.
- `composition` (`src/lib/pipeline/compose/`) typesets the approved copy, the photo or background and the logo with `next/og` (Satori + Resvg) in one of five layouts (`full-bleed`, `split`, `framed`, `card`, `poster`), in the brand fonts and colours; the image model never renders text. `sharp` normalises images (rotation, cover crop, WebP) and encodes the final JPEG. The post is saved as a `generated` Asset.
- `quality_check` combines measured checks (copy length, exact text, contrast, fit, size, logo, fonts, image source, the image review's verdict) with an LLM copy review. Each failure names the stage that owns it.
- Structured LLM output (`runAITask`): JSON that fails its schema gets one repair round (the model sees the validation error) before the deterministic mock is used; free-prose fields are trimmed rather than rejected. LLM messages can carry images (`AIMessage.images`) in all three providers. Each provider attempt times out after 90 s (`AI_TIMEOUT_MS`), so a provider that stops answering cannot stall a generation. Calls walk a model chain (`modelChain`: the configured models, then cheaper or older ones; frequent tasks start on Flash-Lite) under per-key, per-model request budgets (`quota.ts`, Gemini free-tier RPM/RPD built in, 429 details respected), rotating across keys; a model out of quota, retired or stalled hands over to the next. Fallback reasons include the network cause (e.g. `fetch failed (UND_ERR_CONNECT_TIMEOUT)`).
- The orchestrator (`src/lib/pipeline/orchestrator.ts`) runs the stages from the first unfinished one, persisting each stage record (output, provider, model, cost, latency, attempts) so the UI can show progress. QC failures go back to the responsible stage with the reviewer's instructions, at most twice; then the post is delivered with its report. Copy-only fixes re-typeset the same layout and image, so no second image is paid for.
- Regeneration creates a new version (`parentId`) that copies the finished stages before the restart stage; the source version is never modified.
- **Short video** (`format: "video"`): the script adds one on-screen line per scene (`beats`); the storyboard plans one `reel` scene per line (picture, camera motion, text position) plus a closing brand card, with timing computed from reading speed so the video lands in 15–30 s; asset selection and image generation run per scene (scenes drawn in parallel). Composition renders each scene's text as a transparent overlay with the same composer (`mode: "overlay"`, `reel`, `reel-card` and `end-card` layouts inside the Reels/Shorts safe area; the storyboard's named style picks the scene layout and the transition between scenes), prepares each picture at 2× for smooth motion, and hands a provider-neutral `VideoTimeline` to `renderVideo` (`src/lib/video/`): ffmpeg locally, Shotstack where ffmpeg cannot run. When a TTS provider is configured (`src/lib/ai/speech/`), composition also speaks one voiceover line per scene and for the closing card, times the scenes to it, mixes a narration track into the timeline and writes WebVTT subtitles; a failed voice leaves the video silent. Sitare owns every creative decision; the renderer is infrastructure, so Canva-like services plug in at that boundary. QC checks every scene, the length and the closing card.
- Execution uses a persisted job row + Next.js `after()` + client polling — no external queue while usage is small. Jobs that stop updating for 10 minutes are marked failed on the next read. Switching to a queue later only changes how `runGeneration` is started.

## Retention (flag `retention`)

Behind the `retention` flag. Phase 0 prepares a daily list of patients to message and the message text; the owner sends it from their own WhatsApp via a `wa.me` link. Nothing calls WhatsApp or any provider. It has its own store (`src/lib/retention/store.ts`, outside the main `Repository`), its own API under `/api/retention` and its own tables, so it adds and removes cleanly. Phase 1's foundation is an opt-in provider layer, `src/lib/retention/providers` (a `WhatsAppProvider` interface with a deterministic `mock` and a Twilio adapter, the same pattern as `src/lib/publish/providers`); `src/lib/retention/send.ts` holds the send rules (recorded consent, no opted-out contacts, per-kind cooldown, compliance check, every attempt logged) so they apply to every provider, and `/api/retention/webhook` receives signed delivery and STOP callbacks. Design, rules and phases: docs/plans/RETENTION.md.

## Publishing and the learning loop (flags `publishing`, `performance`)

Behind the `publishing` and `performance` flags (`src/lib/features.ts`).

```
finished generation ──► startPublication ──► Publication (queued)
   (script: caption,        │ validates, never posts the same thing twice,
    hashtags; output asset) │ stores Sitare's predicted score
                            ▼
                     runPublication (after())
                            │ signed URL for the file + workspace's profile key
                            ▼
              PublishProvider (ayrshare | meta | youtube | direct | mock)  ──►  platform
                            ▲
 /api/cron/insights/sync ───┘ fetchInsights ─► Post (real numbers, generationId, externalId)
                                                  │
                          accountSignals ◄────────┘  (small samples shrunk toward average)
                                  │
              Ideas ("your educational posts earn 1.4×…"), predictor, AI context
```

- `src/lib/publish/` mirrors the AI layers: `types.ts` (contract), `providers/` (Ayrshare, mock, `meta`, `youtube`, `direct`), `index.ts` (config, registry, retry), `service.ts` (publish flow), `insights.ts` (sync), `account.ts` (loads a workspace's decrypted credentials), `credentials.ts` and `oauth.ts` (the OAuth connection for the direct providers). Sitare owns what to post and when; a provider only carries it and reports numbers.
- `snapshots.ts` runs in the same cron: per workspace it reads the account's own numbers through the optional `fetchAccountInsights` on the provider interface and upserts one `DailyMetric` row per day (`analytics/daily-metrics.ts` is the pure builder); `?backfill=1` asks for as much history as the provider has, up to 90 days.
- Calibration: `scoring/calibration.ts` (pure) fits a per-workspace bias and slope from stored publish-time predictions vs. outcomes; `analytics/calibrate.ts` loads it, and `loadWorkspaceContext`, the Ideas page and the predictor pass it to `computePerformanceScore`. The prediction stored at publish time stays the raw score so the fit never learns from its own output.
- A `Post` exists only once it has real numbers, so a just-published item never drags averages down. A scheduled post becomes published when the sync first sees numbers for it.
- **Workspace AI keys** (`src/lib/ai/workspace-secrets.ts`, table `WorkspaceAiSecret`): an Owner stores a provider key in Settings; it is sealed with `AI_SECRETS_KEY` (AES-256-GCM, bound to `workspace:provider` so a copied row will not decrypt) and never returned, only "set" and the last 4 characters. Routes call `resolveAIOverrides(headers, workspaceId)` once, before queuing work, which decrypts the key for the provider in use and hands the AI layer an ordinary `AIRequestOverrides` marked `source: "workspace"` (never readable from headers). The AI layer, the orchestrator and the stages are unchanged and the browser still never calls a provider. Precedence: browser headers (only where the workspace has no key for that provider, or in development) > workspace key > environment. A stored key that cannot be read fails the request with a clear message rather than falling over to the environment's key. Only Owners can set or clear keys (`assertCanManageAISecrets`); RLS is on with no policy.
- Provider secrets (a workspace's profile key) are encrypted with `SOCIAL_TOKEN_KEY` (`src/lib/crypto/secret-box.ts`) in `SocialConnection`, which has RLS on and no policy: only the server reads it.
- **Direct providers** (`meta` = Instagram Graph API, `youtube` = YouTube Data API v3, `direct` = both by platform) sit behind the same `PublishProvider` interface, so callers are unchanged; Ayrshare stays the default. A workspace's OAuth tokens for Instagram and YouTube are one JSON document, encrypted into the existing `SocialConnection.secretEnc` (provider = the configured name; no new table). `loadPublishAccount` decrypts it per call and gives the adapter an `onCredentialsChanged` hook, so a token the adapter renews (Instagram's 60-day token, YouTube's hourly access token) is stored again. Connecting runs through `/api/social/oauth/[platform]/authorize|callback`; the `state` is HMAC-signed (key derived from `SOCIAL_TOKEN_KEY`) and bound to workspace, user, platform and a 10-minute expiry. Instagram cannot schedule or deduplicate, so scheduling is refused and the publish step is never retried blindly; YouTube scheduling uses private + `publishAt`. These adapters are tested with stubbed `fetch` only and have never been run against live accounts or passed platform review.

## Trend ingestion

A background trend fetcher feeds Content Ideas with what is trending now. Source research and limits: `docs/research/TREND_SOURCES.md`.

```
Vercel Cron, hourly   ─► GET /api/cron/trends/fetch ─► src/lib/trends/sources/* ─► normalise + dedupe ─► TrendSignal (+ TrendObservation)
Vercel Cron, 6-hourly ─► GET /api/cron/trends/match ─► per workspace: candidates ─► matchTrends (1 LLM call) ─► Trend rows, origin "live"
/ideas · discoverTrends · performance score ─► repo.listTrends (seeded + unexpired live trends)
```

- **Sources** (`src/lib/trends/sources/`) implement one `TrendSource` interface, like the AI providers. A new source is a new file plus a line in `sources/index.ts`.

  | Source | Kind | Scope | Key |
  |---|---|---|---|
  | Google Trends "Trending Now" RSS | `topic` | country; what is searched nationally right now (mostly sports, entertainment, politics) | none |
  | Google News RSS search | `news` | one query per industry, country edition, last 2 days | none |
  | Google Autocomplete | `demand` | what people nearby search for: industry terms × the cities of the workspaces in that industry | none |
  | Reddit hot feeds (Atom) | `news` | industry communities (`INDUSTRY_SUBREDDITS`); one subreddit per run, rotating, because Reddit allows about one unauthenticated request a minute | none |
  | YouTube `mostPopular` | `topic` | country chart, 25 videos; view counts are capped in scoring so they do not outrank search buckets | `YOUTUBE_API_KEY` (off without it) |
  | Calendarific | `seasonal` | national and state holidays for the next 60 days, weekly | `CALENDARIFIC_API_KEY` (off without it) |
  | GDELT DOC 2.0 | `news` | industry news in the country's outlets | opt-in, `TRENDS_GDELT_ENABLED=true` (it answers HTTP 429 to most clients; Google News replaced it) |

  `news` and `demand` signals carry the industry that asked for them (`topic`), and only workspaces in that industry see them.
- **Debugging trend quality.** `GET /api/cron/trends/debug` (same bearer token; `?workspace=<id>` for one workspace) returns, per source, how many signals are stored and the best few, per workspace the candidates the matcher would offer, and for each live trend the signal it came from. It makes no model call (`src/lib/trends/diagnostics.ts`).
- **Regions** come from the workspaces: the country (`TRENDS_DEFAULT_COUNTRY`, default `IN`) plus the Indian state found in each workspace's location (`IN-UP`). Country-only sources skip state regions.
- **Ingestion** (`ingest.ts`) is global — signals are stored once and shared by all workspaces. Keys are normalised (lowercase, no punctuation or stopwords, sorted tokens) and near-duplicates from the same source and region (token Jaccard ≥ 0.8, last 7 days) update the existing row. Every fetch appends an observation. Each source runs in its own try/catch; a 429 stops that source for the run. Signals unseen for 14 days are pruned; upcoming calendar events are kept.
- **Scoring** (`score.ts`, pure) maps signals onto the existing Trend metrics: traffic on a log scale, a 24 h freshness half-life (topics from when they leave the Google feed, news from first seen), velocity = peak traffic in the last 6 h vs the previous 24 h average, and a ramp toward calendar events over the last 21 days. Competition has no measured source yet and uses a per-kind default. Labels and opportunity use the formulas in `src/lib/scoring/trend-metrics.ts` (shared with the demo seed).
- **Matching** (`match.ts`) picks up to 40 candidates per workspace (its regions; industry news and local demand only from its own industry; at most 12 topics, 14 news, 10 demand and 10 events, so national headlines cannot crowd out the rest; cross-source near-duplicates removed), drops obviously unsafe ones with a keyword prefilter (`safety.ts`), then makes one `matchTrends` call (`src/lib/ai/services/match-trends.ts`) that returns relevance, a brand-safety verdict and three ideas per candidate. Safe matches with relevance ≥ 50 become up to 12 live `Trend` rows, replacing the previous set. Topics and news expire after 72 h, events the day after they happen. With no AI provider the deterministic mock (vocabulary overlap) is used.
- Content Ideas needs no special handling: live trends are ordinary `Trend` rows, and their cards carry a *Live* badge.
- The cron routes require `Authorization: Bearer $CRON_SECRET` and do nothing in demo mode (no database).

- Asset files sit behind a storage interface (`src/lib/storage/`: private Supabase Storage bucket, or the local filesystem in development). The browser never gets a storage URL directly; `/api/assets/[id]/file` checks workspace access first.

## Live trend pipeline (flag `trends`)

A second, separate trend system: where the trend fetcher above runs on a schedule for everyone and
feeds Content Ideas, the live trend pipeline (`src/lib/trend-intel/`) scans on demand for **one
business and its service area**, filters what a brand must not touch, matches trends to the
business and turns one into a post. It powers the *Live trends for your business* panel on the
Trends page (`/trends`, restored on this branch with the `trends` flag on; see
[MVP_SCOPE](../MVP_SCOPE.md)). The two share no tables: the fetcher owns `TrendSignal` /
`TrendObservation` / `Trend`, the pipeline owns `TrendScan`, `SourceObservation` and the other
tables in [TREND_PIPELINE.md](TREND_PIPELINE.md#data-model-prisma-all-additive).

```
Trends page ──POST /api/trends/scan──► TrendScan (running) ──► after(): src/lib/trend-intel
     │        location (PIN → state, city, languages) → registry sources (parallel, shared cache)
     │        → rank v1 | v2 + safety → match (LLM or playbook)
     └── poll GET ◄──────── TrendScan (ready: reports, trends, matches)
"Create post" ──POST /api/trends/generate──► GenerationInput.trend ──► content generation pipeline
feedback (shown, dismissed, accepted, generated…) ──► nightly /api/cron/trend-weights ──► SourceReliability
```

- One adapter per source behind a registry with a legal status per source; only official or public, low-risk sources are on by default (`TREND_SOURCES_ENABLED` opts others in). A failing source is a report row, never a failed scan.
- **Location**: `WorkspaceLocation` is the confirmed service area. Onboarding's contact step seeds an unconfirmed one from the PIN code and city; the Trends page banner and Settings ask the owner to confirm it (`/api/workspace/location`).
- Matching uses `runAITask`, so it follows the configured LLM provider; the rules playbook covers the no-key case. Ranking v2, shadow mode and the model safety review are behind env flags.
- The trend reaches the script and storyboard prompts (`src/lib/pipeline/trend.ts`), and healthcare trend rules are a QC check; the image is always original (trend pictures are references).

## Business Co-worker

An assistant for the business owner (`src/lib/coworker/`), shown at `/coworker`. The brief is built
the first time it is requested (`GET /api/coworker/brief` builds one when none exists) and rebuilt on
demand.

```
business profile + curated industry playbook + Sitare trends + web results (optional)
        └──► runAITask (provider-agnostic, playbook mock) ──► CoworkerBrief row ──► /coworker
```

- Web search sits behind `src/lib/web/search.ts` (Tavily or Brave, chosen by env); it never throws and the browser never calls it.
- `playbooks.ts` holds per-industry trends, pre-packed products to stock, competitive moves and customer-tip topics, so the co-worker is useful with no keys at all.
- Chat (`/api/coworker/chat`) adds the brief, account context and — for "latest/trend/price" questions — a web search, and returns the sources it used.

## Customer Assistant

Each business can talk to its own customers or patients (`src/lib/customers/`, `/customers`). It is
separate from Retention (above): retention is an owner-driven follow-up list sent from the owner's
WhatsApp; customers get a private portal with their messages and an assistant.

```
business ──send tip / reminder / note / prescription──► CustomerMessage ──► /c/<token> (private portal)
                                                                              │
customer ──question──► /api/portal/<token> ──► emergency rule? ──► assistant (grounded) ──► reply stored
```

- Consent is required to add a customer and to send messages; withdrawing it blocks sending; delete erases the customer and messages (DPDP Act 2023 / Rules 2025).
- Portal access is a random 32-character token per customer (rotatable). The portal view never includes the business's private notes. Pages are `noindex` with `no-referrer`.
- Prescriptions are structured (items, dose, frequency, duration, advice, follow-up) and require the doctor's name and registration number; only healthcare workspaces may send them.
- The assistant answers only from the business profile, the business's own rules and the messages this customer received. It restates prescriptions verbatim, never changes doses or suggests medicines, and emergency phrases are answered by a fixed 112/108 message without a model call. Portal chat is rate-limited per link.
- Delivery uses the portal link plus prefilled WhatsApp/SMS/email links from the business's own phone, so no messaging API is needed.

## Plans, Stock & Margins, Appointments

- **Plans** (`src/lib/plans.ts`): `Workspace.plan` (`starter` / `growth` / `pro`) and the segment (clinic for `healthcare-*` industries, else business) decide which plan features a workspace has. Navigation shows locked items linking to `/plan`; pages and APIs enforce it (`402`). Plans are commercial gating and sit beside the product module flags in `src/lib/features.ts`, which decide whether a module ships at all.
- **Stock & Margins** (`src/lib/stock/margins.ts`, pure): true margin per wholesaler quote after schemes, discounts and credit, best supplier, verdicts, reorder and expiry alerts; computed on read, never stored.
- **Appointments** (`src/lib/appointments/`): per-customer visits with one-tap WhatsApp reminders (deep links, consent required), no-show rate and follow-ups due.
- Their tables live in `prisma/schema/operations.prisma`.

Status: the image-post pipeline is complete end to end (data model, storage and asset upload, all six stages, orchestrator, `/api/generations`, and the Create Post screen in `/generator`), and short videos run on it (motion and closing card, voiceover and subtitles, background music, the business's own clips, vision review of composed frames). AI calls stay inside per-key, per-model quotas with model chains. Plans, status and what comes next: [plans/](../plans/README.md).
