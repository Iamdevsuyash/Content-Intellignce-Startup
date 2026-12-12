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
| Trend fetcher | `src/lib/trends/*` | Cron-driven trend signals per region (country, state, city) that become live `Trend` rows for Content Ideas; service areas in `src/lib/trends/location` |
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
- **Vertical packs** (`src/lib/verticals`): industry-level suggestions (services, post types, seasons, photo checklist, hidden categories). Skin & Hair, General Physician, Dental, Physiotherapy, Homeopathy and Ayurveda have packs; other industries get a generic one, which for clinics hides promotional, testimonial and before-after ideas and offers no "Offer" post type.
- **Languages**: interface language is a cookie (`src/lib/i18n`, English source catalog, Hindi typed against it; sections whose Hindi is unreviewed are listed in `HI_NEEDS_NATIVE_REVIEW`); content language is the workspace's `brand.language` (overridable per post). The script and video-script prompts carry a Hindi contract (Devanagari, spoken register, respectful *aap*).
- **Hindi on images**: Satori cannot shape Devanagari, so text zones with Indic or Arabic script are typeset by sharp/Pango (`compose/shaped-text.ts`) and placed as pictures; measured line counts feed the layout through a `TextMeter`. Latin zones are unchanged.
- **Compliance** (`src/lib/compliance`): every clinic type (`healthcare-*`) starts with the `nmc-india` ruleset (`complianceDefaults`; dental and other clinics joined in migration `20261019100000_clinic_rules_for_every_clinic`). The ruleset gives generation prompts their rules, quality check its warnings, and the composer its facts strip (`compose/footer.ts`): under an image post, and on a video as `VideoTimeline.layers` (`compose/footer-layers.ts`: the AI mark throughout, the doctor/contact strip over the closing card) that both renderers draw. Facts on posts and videos come from structured profile data, never from a model.
- **Workspace look and feel** (`src/lib/theme`, `src/components/theme`): the app is themed per business. `brand-theme.ts` turns the business's colours (else its kind of business's default) into an OKLCH override stylesheet for light and dark; the primary is nudged until text on it, and it as text, meets WCAG 4.5:1, and only validated hex values ever reach the CSS. `(app)/layout.tsx` injects it with `BrandTheme` and sets light/dark before first paint (cookie `sitare-theme`, else the vertical pack's `defaultTheme`: light for clinics). `identity.ts` gives the shell the business's name, mark (uploaded logo, else initials), kind of business, owner title ("Dr."), navigation vocabulary from the pack ("Business photos", "Settings") and profile gaps; the sidebar, top bar, phone bottom navigation and the home welcome header read it. Sitare appears as "Powered by". Onboarding previews the chosen palette live.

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
/ideas · discoverTrends · performance score ─► repo.listTrends (unexpired live trends; seeded ones only in demo mode)
/ideas card ─► /generator?topic=…&trend=<id> ─► POST /api/generations { trendId } ─► GenerationInput.trend ─► script, caption and image prompts
```

- **Sources** (`src/lib/trends/sources/`) implement one `TrendSource` interface, like the AI providers. A new source is a new file plus a line in `sources/index.ts`.

  | Source | Kind | Scope | Key |
  |---|---|---|---|
  | Festival calendar (`festivals`) | `seasonal` | Sitare's own calendar (`data/local-events/<year>.json` plus `LocalEvent` rows): national events for the country, regional ones for their states, city ones (Ganesh Chaturthi in Pune, Chhath in Varanasi) for the businesses' cities. Dates for 2026/27 are hand-curated and approximate | none (no network) |
  | Google Trends "Trending Now" RSS | `topic` | country (mostly sports, entertainment, politics) and each Indian state a business is in (`geo=IN-UP`: mostly local-language searches) | none |
  | Weather and air (`weather`, Open-Meteo) | `local` | each business city: heat, cold, heavy rain, strong UV, humidity, air quality above AQI 100; ordinary days produce nothing; one key per condition and city, so the next reading updates it | none |
  | Google News RSS search | `news` | one query per industry, country edition, last 2 days | none |
  | Google Autocomplete | `demand` | what people nearby search for: industry terms × the cities of the workspaces in that industry | none |
  | Reddit hot feeds (Atom) | `news` | industry communities (`INDUSTRY_SUBREDDITS`); one subreddit per run, rotating, because Reddit allows about one unauthenticated request a minute | none |
  | YouTube `mostPopular` | `topic` | country chart, 25 videos; view counts are capped in scoring so they do not outrank search buckets | `YOUTUBE_API_KEY` (off without it) |
  | Calendarific | `seasonal` | national and state holidays for the next 60 days, weekly | `CALENDARIFIC_API_KEY` (off without it) |
  | GDELT DOC 2.0 | `news` | industry news in the country's outlets | opt-in, `TRENDS_GDELT_ENABLED=true` (it answers HTTP 429 to most clients; Google News replaced it) |

  `news` and `demand` signals carry the industry that asked for them (`topic`), and only workspaces in that industry see them.
- **Source health.** Every fetch is counted per source, region and day in `SourceHealthDaily` (ok, empty, error, 429, latency p50/p95, item count; `src/lib/trends/health.ts`). Recording never fails a run.
- **Debugging trend quality.** `GET /api/cron/trends/debug` (same bearer token; `?workspace=<id>` for one workspace) returns, per source, how many signals are stored and the best few, a week of source health, per workspace the candidates the matcher would offer, and for each live trend the signal it came from. It makes no model call (`src/lib/trends/diagnostics.ts`).
- **Regions** come from the workspaces: the country (`TRENDS_DEFAULT_COUNTRY`, default `IN`) plus, for each Indian business, its state (`IN-UP`) and city (`IN-UP:varanasi`). They are read from the business's service area (`WorkspaceLocation`, `src/lib/trends/location`: PIN code → state, city, coordinates and customer languages; seeded by onboarding, confirmed in Settings, backfilled from the free text with `npm run trends:backfill-locations`), otherwise from the free-text location. Each source declares which regions it serves; most are country-only.
- **Ingestion** (`ingest.ts`) is global — signals are stored once and shared by all workspaces. Keys are normalised (lowercase, no punctuation or stopwords, sorted tokens) and near-duplicates from the same source and region (token Jaccard ≥ 0.8, last 7 days) update the existing row. Every fetch appends an observation. Each source runs in its own try/catch; a 429 stops that source for the run. Signals unseen for 14 days are pruned; upcoming calendar events are kept.
- **Scoring** (`score.ts`, pure) maps signals onto the existing Trend metrics: traffic on a log scale, a 24 h freshness half-life (topics from when they leave the Google feed, news from first seen), velocity = peak traffic in the last 6 h vs the previous 24 h average, and a ramp toward calendar events over the last 21 days. Competition has no measured source yet and uses a per-kind default. Labels and opportunity use the formulas in `src/lib/scoring/trend-metrics.ts` (shared with the demo seed).
- **Matching** (`match.ts`) picks up to 40 candidates per workspace (its country, state and city regions; industry news and local demand only from its own industry; at most 12 topics, 14 news, 10 demand, 10 events and 4 local conditions, so national headlines cannot crowd out the rest; cross-source near-duplicates removed, including the same festival from both calendars a day apart), drops obviously unsafe ones with a keyword prefilter (`safety.ts`: deaths, disasters, crime, violence, politics, communal conflict, adult content, gambling, health scares; religion words pass next to a festival name; "heart attack" passes for clinics), marks solemn occasions (Pitru Paksha) so the model writes a respectful post and no offer, ranks a trend found on several sources higher (+5 per other source, up to two) and names those sources to the model, then makes one `matchTrends` call (`src/lib/ai/services/match-trends.ts`, fast model tier) that returns relevance, a brand-safety verdict and three ideas for each candidate the business can use (at most 15, so the answer is not cut off). Safe matches with relevance ≥ 50 become up to 12 live `Trend` rows, replacing the previous set. Topics and news expire after 72 h, local conditions after 24 h, events the day after they happen. With no AI provider the deterministic mock (vocabulary overlap) is used.
- **Content Ideas** (`src/app/(app)/ideas`) reads live trends as ordinary `Trend` rows (cards carry a *Live* badge); a signed-in business never sees the seeded demo trends. Ideas the workspace's compliance ruleset flags are dropped (`compliantIdeas`, also applied before the match stores them). With no live trends yet it shows starter topics instead: celebrations coming up in the business's regions (`upcomingCelebrations`, solemn occasions left out) and topics from its own profile. AI recommendations (`discoverTrends`, one main-tier call) run only when the owner asks for them.
- **Trend → post.** An idea card links to Create Post with the trend's id. The page and `POST /api/generations` rebuild a `TrendBrief` (name, angle, a few hashtags, solemn flag) from the workspace's own unexpired `Trend` row (`src/lib/trends/brief.ts`), never from what the browser sends; an expired or foreign id simply drops out. The brief is stored on `GenerationInput.trend`, so regenerated versions keep it, and `trendPromptLines` adds it to the script, video-script and both storyboard prompts (a solemn occasion asks for a respectful message only). Create Post shows it as a "Based on" chip the owner can remove; picking a different idea chip drops it too.
- The cron routes require `Authorization: Bearer $CRON_SECRET` and do nothing in demo mode (no database).

- Asset files sit behind a storage interface (`src/lib/storage/`: private Supabase Storage bucket, or the local filesystem in development). The browser never gets a storage URL directly; `/api/assets/[id]/file` checks workspace access first.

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
