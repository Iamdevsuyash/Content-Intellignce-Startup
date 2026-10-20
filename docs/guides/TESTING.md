# Sitare — Verification & Testing

Verification is offline: static analysis plus unit and end-to-end tests that exercise the data generator, the scoring heuristic, the AI provider, image and speech layers, every AI service in mock mode, the trend fetcher and its location model, and the whole generation pipeline for image posts and videos (with `fetch` stubbed and real ffmpeg renders). No dev server, database or external API is required. Live runs against real providers are recorded per date below.

## Commands

| Command | What it checks |
|---|---|
| `npm run typecheck` | `tsc --noEmit` across the whole project |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `npm run test` | Node's built-in test runner via `tsx` over `tests/*.test.ts` |
| `npm run check` | All three, in order |
| `node scripts/smoke-demo.mjs http://localhost:3000` | Demo-mode smoke check against a running server (co-worker, customers, stock, appointments, plans). Written on `feature/live-trend-pipeline` before `main`'s read-only demo and flags; not re-run since the merge |

The trend data jobs (`trends:seed-events`, `trends:backfill-locations`, `trends:import-pincodes`) are described in [ARCHITECTURE](../reference/ARCHITECTURE.md#trend-ingestion).

`npm run test` passes `--conditions=react-server` to Node so the `server-only` guard used by server modules resolves to a no-op outside React (the same condition React itself uses for Server Components).

## Test suites (small sample)

### `tests/demo-data.test.ts`
- Volumes: 50 posts, ≥180 daily metrics, 12 trends, 5 competitors, ≥15 calendar items.
- Determinism: regenerating the dataset yields identical output (stable server/client renders).
- Calibration: last metric date equals the demo "today" (2026-09-03) and follower count matches the workspace.
- Consistency (10-post sample): impressions ≥ reach, engagements ≤ reach, scores within 0–100.
- Trends: all four labels (Rising, Growing, Exploding, Early Opportunity) present; 12-week history; ≥3 content ideas each.
- Competitors: 26-week follower history ending at current followers; 8 recent posts; format mix sums to ~100.

### `tests/scoring.test.ts`
- Score is bounded, seven factors with weights summing to 1, every factor has an explanation.
- A strong educational reel at 7 PM outranks a promotional image at 3 AM and the weak idea receives concrete improvements.
- Hook pattern scoring, trend matching and category inference behave as designed.
- Calibration: off below the minimum sample, shrunk toward no change for small samples, recency-weighted, slope and bias clamped, pairs built from publications and posts (young, unpredicted and duplicate ones skipped), and the raw score kept beside the calibrated one.

### `tests/retention.test.ts` (36 tests)
- Phone numbers: the formats people type normalise to one form; landlines and short numbers are rejected; `wa.me` links encode the message.
- Dates: workspace-timezone "today", day-first spreadsheet dates, appointment times converted correctly across timezones and daylight saving.
- CSV import: quotes, CRLF, flexible headers, bad rows reported by line while good rows import, duplicates, missing columns.
- Messages: three kinds in English and Hindi, details filled in, no promotional wording.
- Daily list: appointments today and tomorrow only, overdue follow-ups, check-ins, one nudge per person, booked-for-later people skipped, opt-outs excluded, cooldowns, the workspace calendar decides "today".
- Store: workspace isolation, duplicate phones, default language, opt-out and back in, import keeps stored values and opt-outs, deleting removes history, the demo seed fills every group.

### `tests/retention-whatsapp.test.ts` (39 tests)
- Opt-out words (English and Hindi) match exact replies, not sentences containing "stop"; delivery status only moves forward and `failed` never undoes `delivered`.
- Configuration: API sending stays off unless `WHATSAPP_PROVIDER` is set; templates picked by kind and language.
- Mock provider: deterministic ids, signed webhooks, tampering refused. Twilio adapter (stubbed `fetch`, never live): documented endpoint, basic auth, form body, template variables, error mapping, signature algorithm, delivery and inbound parsing, wrong or missing signature refused.
- Send rules: consent required, opted-out never messaged, cooldown per kind across channels, compliance check, every attempt (blocked and failed included) recorded with `whatsapp-api`, failed attempts do not hold the cooldown, a pending send does, templates, workspace isolation, phase 0 unchanged.
- Webhook events: late callbacks ignored, failed delivery recorded, STOP opts the number out in every workspace.

### WhatsApp marketing (`tests/whatsapp-*.test.ts`, 139 tests, all offline; nothing has talked to the live Meta API)
- **`whatsapp-domain` (27)**: consent matrix and one-message-per-phone selection, audience tags, consent never inferred or downgraded, whole-message opt-out words, template variable resolution and sanitising, media URL rules, contact and CSV validation with line-level errors and duplicates, forward-only delivery status, failure classification (what is safe to retry), backoff, cost estimates only from a configured rate.
- **`whatsapp-store` (20)**: tenant isolation of every store method (contacts, templates, campaigns, recipients, account, audit), the same number in two workspaces, opt-out scoped to one workspace, a phone number connectable to one workspace, exclusive claiming under concurrent workers, compare-and-set updates, stale `sending` recovery, stats from recipient rows only.
- **`whatsapp-cloud` (27)**: Meta payload and URL shapes against stubbed `fetch`, bearer token never in URLs or error messages, `appsecret_proof`, error mapping to transient / permanent / unknown, template listing by cursor (never following `paging.next`), the offline mock, configuration, encrypted token round-trip and workspace binding, the connection service (nothing saved when Meta rejects the token, expired token marks the account invalid).
- **`whatsapp-campaigns` (34)**: draft validation, preview and estimate, launch queues without sending, ineligible contacts recorded as skipped with reasons, double launch launches once, exactly-once sending with two workers, bounded batches, opt-out between queue and send honoured, retries with backoff then success or give-up, permanent and unknown failures never retried, crashed-worker rows never re-sent, expired token pauses and resume continues, cancel, scheduled start, workspace-scoped runs.
- **`whatsapp-webhook` (19)**: signature and handshake, Meta payload parsing, out-of-order and duplicate callbacks, concurrent callbacks, pricing capture, failed-after-delivered ignored, STOP scoped to the receiving workspace, and the public route handler (bad signature changes nothing, valid one applies, 404 when off).
- **`whatsapp-contacts` (12)**: contact service, audited consent changes, tenant scoping, CSV dry run and real import.

### `tests/ai-layer.test.ts`
- No configuration → mock provider; keys auto-detect the provider; per-request overrides win.
- Comma-separated key pools round-robin and a 429 puts the failing key into cooldown.
- `describeConfig()` never leaks raw keys.
- A provider that stops answering is abandoned after the per-attempt timeout and retried once.
- JSON extraction handles fenced, prefixed and bare JSON; Zod validation rejects out-of-range output.

### `tests/ai-secrets.test.ts`
Workspace AI keys: encryption round trip with a fresh nonce and no plaintext; tampered value, nonce, tag and truncation detected; a value bound to its workspace and provider will not decrypt elsewhere; its own key separate from the publishing key; saving fails closed without `AI_SECRETS_KEY`; Owner-only set and clear (members, viewers and anonymous rejected, nothing changes); workspace isolation; precedence browser (development only) > workspace > environment, including the environment's provider, a browser base URL ignored for a workspace key, `source` not forgeable from headers, an unreadable key failing loudly; and the key absent from every browser-facing response (only the last 4 characters).

### `tests/ai-services.test.ts`
All nine services run in mock mode against the demo workspace and their outputs are validated against the same Zod schemas used for live LLM output:
`analyzeContent`, `analyzePost`, `discoverTrends`, `generateContentIdeas`, `predictPerformance`, `analyzeCompetitors`, `generateContentStrategy`, `optimizeContent`, `strategistChat` (all six core questions).

### `tests/brand-assets-generations.test.ts`
Brand profile form parsing, brand defaults/merging, and workspace scoping of assets and generations.

### `tests/asset-storage.test.ts`
Image format and dimension detection from file headers (PNG, JPEG, WebP), upload limits, asset metadata validation, the local storage driver (including path-traversal rejection) and logo selection in the brand form.

### `tests/pipeline-stages.test.ts`
Script and storyboard stages: deterministic, schema-valid mocks built from the workspace (no hard-coded business data), brand/tone/language/feedback injected into prompts (LLM stubbed at `fetch`), hashtag normalisation, mock fallback on invalid model JSON, storyboard text always copied from the script with headline and CTA guaranteed, logo placement dropped when no logo exists, and text-free background prompts with the brand palette.

### `tests/asset-selection.test.ts`
Asset-selection stage: keyword extraction, upscale/crop fit per template slot, filtering of logos, generated, video and too-small assets, usage penalty, the business's own pick used without a model call, generation without a model call when nothing is usable, mock rule choice, logo resolution, the keyed LLM shortlist mapped back to real ids (stubbed at `fetch`), LLM choosing to generate, and fallback to the rule choice on an unknown key.

### `tests/image-providers.test.ts`
Image-provider layer with `fetch` stubbed: provider/model resolution from env, Cloudflare request shapes per model (multipart klein, JSON schnell), size rounding, retries on rate limits then mock fallback with `fallbackReason`, no retry on client errors, list-price cost, and the deterministic mock PNG.

### `tests/composer.test.ts`
Composer: readable text colours for any brand colour and scheme, default palette, word-boundary wrapping and font-size fitting, layout geometry (text, image and logo inside the canvas without overlap, image slots matching `TEMPLATE_IMAGE_SLOTS`), and every template rendered to a 1080×1350 JPEG with ≥ 4.5:1 text contrast.

### `tests/video-pipeline.test.ts`
Short videos: timing inside 15–30 s for 2–5 lines, storyboard building (one `reel` scene per line plus the closing card, exact text, short drafts repeated with new motion), copy edits re-timed and a changed line count refused, the ffmpeg filter graph (motion, overlay fades, cross-fade offsets, BT.709 limited range), the Shotstack edit (track order, timing, effects), its publish → render → poll → download flow and failure messages (stubbed `fetch`), renderer selection from configuration, video QC (length and text-accuracy failures), and the whole pipeline offline: a real ffmpeg render probed for 1080×1920 H.264 yuv420p and duration, QC passed with per-scene checks, and an edit-only version that re-renders without new pictures. Rendering tests are skipped when ffmpeg is not installed.

### `tests/video-facts.test.ts`
Doctor identity and AI mark on video: the facts layers in English and Hindi (mark in the top margin, strip at the foot of the closing card's safe area, none without details, mark-only and strip-only), the closing card planned above the strip, the layers in the ffmpeg filter graph and the Shotstack edit, the video quality checks (pass, missing, switched off, no registration number, doctor line too brief, no ruleset), a real ffmpeg render (mark from the first frame, strip only over the closing card, nothing else changed), and a full offline run for a workspace with a doctor. Rendering tests are skipped without ffmpeg.

### `tests/quota.test.ts`
Rate budgets and model chains: Gemini free-tier limits with overrides and `off`; keys rotating within per-minute limits, a wait when every key is full and `exhausted` at the daily limit; Gemini 429 details (daily vs per-minute, retry delay); the Pacific-midnight reset across PDT/PST; chains for writing and for frequent tasks; and `complete()` rotating keys on a used-up model, skipping a retired one (404) and not calling a model again once it is known to be out.

### `tests/voiceover.test.ts`
Video voiceover: WAV parse/write, silence trimming, placement and levelling to −16 dBFS; the Gemini TTS request (only the words, a voice chosen by tone) and all-or-nothing failure; spoken-text cleaning and fallbacks; scene timing that fits each spoken line before the next cross-fade; edited lines re-spoken; WebVTT cues; the narration in the ffmpeg arguments and Shotstack edit; a full offline video with a stubbed voice (AAC track, lines inside their scenes, subtitles, QC pass, edit re-spoken) and a failing voice that leaves the video silent with a QC warning.

### `tests/image-review.test.ts`
Vision review in the image-generation stage: an image with lettering is redrawn with a corrected prompt and the passing one kept, the best of `MAX_IMAGE_ATTEMPTS` kept when every image has problems, the first image kept unreviewed when no model can look at it, positive fixes added for what the review found, and long prose fields clamped at a word boundary instead of rejected.

### `tests/video-hero-clip.test.ts`
AI hero clip: config (off unless a provider is named, a key alone does not enable it), the Veo request, polling and download against a stubbed `fetch`, refused and failed clips, no retry (a retry would bill twice), the offline mock, and whole offline videos that animate only the opening scene, make no clip unless asked, and keep the picture with a reason when the provider fails (rendering tests skip without ffmpeg).

### `tests/music.test.ts`
Background music: loop, level, fade and duck maths (the music drops ~14 dB under a spoken line and recovers between lines), the ElevenLabs request and raw-PCM reading (mono and stereo), the per-tone track cache, error and retry paths, the offline mock, and whole offline videos with music, with it off and with a failing provider (rendering tests skip without ffmpeg).

### `tests/publishing.test.ts`
Publishing: secret encryption (round trip, tamper, wrong key), the Ayrshare adapter against stubbed responses (body, headers, profile key, `posts[]` wrapper, errors and retry rules, Instagram and YouTube analytics), and the service on real offline generations: validation, no double posting, scheduling, a failure kept with its reason and retried, the workspace's own profile key, and no secret in the browser view.

### `tests/publishing-direct.test.ts`
Direct publishing against a stubbed `fetch` that follows Meta's and Google's documentation (never a live account): provider selection and credentials, the signed OAuth `state`, Instagram OAuth (authorize URL, code to long-lived token, refresh) and publishing (image and Reel containers, status polling, no blind retry of the publish step, no scheduling, token renewal stored back), Instagram insights; YouTube OAuth, resumable upload (resume after a dropped connection, scheduled uploads, quota and revoked-access errors, token refresh) and insights; routing in `direct`; and the encrypted stored connection (merge, one-platform disconnect, renewed token saved).

### `tests/insights.test.ts`
Performance feedback: the score a real post gets, the insights sync (numbers into a Post tied to its generation, refreshed not duplicated, scheduled posts going live, waiting for numbers, one failure not stopping the rest), small-sample shrinkage of lifts, the "learned" line on Ideas, and the weakest posts in the AI context. Daily account snapshots: platforms added into one `DailyMetric` row per day, the 90-day window, follower deltas, idempotent re-runs, backfill capped to what the provider returns, the Ayrshare adapter, and no partial write when a platform fails. Calibration from real publications, and its line in the AI context.

### `tests/video-upload.test.ts`
Video clip uploads: ffprobe parsing (including phone rotation), the length and size rules, the storage methods behind direct uploads, and the two-step flow with real ffmpeg-made clips: a valid clip becomes an asset with length, size and a poster; junk, over-long clips, another workspace's path and a missing upload are rejected and cleaned up; the browser-measured fallback without ffprobe.

### `tests/video-clips.test.ts`
Clips as scenes: which uploads can play and how they rank, the ffmpeg and Shotstack instructions, real renders (the clip is on screen, its last frame is held, the next scene is a picture, a missing file falls back to the still), and a whole offline video that opens with a chosen clip.

### `tests/frame-review.test.ts`
Vision review of composed frames: one request for all frames, scene stills (overlay over picture), findings becoming quality-check warnings (never failures), no review without a vision model, and whole offline posts and videos with a stubbed vision model.

### `tests/editor-meme-trends.test.ts` (34 tests, offline)
- Catalogue: unique ids, English and Hindi captions that fit the 120-character limit with a long blank, every industry has at least three formats.
- Scraping (fake `fetch`): Atom parsing keeps only title, link and rank and drops threads, junk and foreign links; spaced per-community requests; a 429 keeps what was read and stops asking; a dead community is skipped and not retried; the cache serves for 3 h, shares one request between concurrent callers, backs off after a 429, serves the last good result on failure and makes no request when `EDITOR_MEMES_SCRAPE_DISABLED=true`.
- Famous meme pictures (`tests/editor-meme-faces.test.ts`, saved real Bing Images pages, fake `fetch`): parsing; only on-topic, safe titles from non-shop pages, template sites first, at most four; the dialogue taken from a title (lists give none); a day's cache, one search per format shared between callers, a back-off after a failure, no request when `EDITOR_MEME_FACES_DISABLED=true`; the download falls back to the search engine's 1080 px copy and refuses non-pictures, tiny and oversize ones; the routes (read-only list and preview, write-only save as a credited `stock` photo) and a meme card drawn with the saved picture.
- Safety: political, abusive and tragic titles are dropped before they are kept; whole-word matching (`emi` is not found in `feminist`).
- Ranking: industry fit beats generic, specific beats broad, a hot post lifts its format with the post as evidence, heat is capped, the owner's words count, the same input gives the same list, captions come in the business's language with the blank filled (business name, then a neutral word, never an invented product).
- On the card: every caption in both languages becomes a valid meme on the `caption-bar` card and keeps the plan valid, an empty caption makes no meme, a third meme is refused.
- Live check, not part of `npm test`: `npx tsx scripts/memes-live.ts` reads the real feeds once and prints the suggestions for four kinds of business.

### `tests/trend-sources.test.ts`, `tests/trend-ingest.test.ts`, `tests/trend-match.test.ts`
Trend fetcher: a real Google Trends *Trending Now* feed parsed, traffic buckets, GDELT articles turned into industry-tagged news signals (plain-text errors, rate limits and deadlines handled); normalised keys, near-duplicate merging, Indian states from a location, the unsafe-topic prefilter; log-scale traffic, velocity, decay and the seasonal ramp; `runTrendFetch` storing and updating signals with failing sources isolated and the time budget respected; `runTrendMatch` storing relevant, safe trends as the workspace's live trends; the cron routes requiring the `CRON_SECRET` bearer token.

### `tests/trend-location.test.ts`, `tests/trend-calendar.test.ts`
Service areas: PIN codes (shape, state from range, prefix and exact tables), state → customer languages, building and backfilling a `WorkspaceLocation`, PIN resolution offline and with the geocoder stubbed, and the PIN importer. The festival calendar: the bundled files are valid, lead-time windows, which trend region (country, state, city) an event belongs to, database rows overriding bundled ones.

### `tests/hf-image-local-auth.test.ts`
The Hugging Face Space image provider (submit → stream → download, quota fallback to the mock) and local development sign-in (never on in production with Supabase configured).

### `tests/coworker-customers.test.ts`, `tests/plans-stock-appointments.test.ts`
Business co-worker brief and chat from the playbook in mock mode, web-search normalisation; the customer portal never exposing private notes, prescriptions restated exactly, emergencies escalated without a model call. Plan and segment gating; the margin engine (schemes, discounts, credit, minimum orders, verdicts, reorder and expiry).

### `tests/multi-tenancy.test.ts`
Workspace isolation between users, calendar and competitor data kept per workspace, and role permissions enforced against cross-tenant operations.

### `tests/generation-pipeline.test.ts`
End-to-end pipeline with offline providers (local storage in a temp dir, `fetch` stubbed): profile + assets + topic → stored, branded 1080×1350 post with logo, QC report and the photo marked used; generated background when no photo fits; a QC copy failure routed back to the script without a new storyboard or image (LLM cost tracked from token usage); delivery with the report after `MAX_QC_ROUNDS`; a failed stage fails the job; regeneration with edited text, a different photo and from an unfinished source; stale jobs.

## Run 2026-10-08 (voiceover, quotas, provider fixes)

| Check | Result |
|---|---|
| `npm run check` | typecheck 0 errors, lint 0 problems, **491 tests in 140 suites pass** (video and voiceover render tests use the local ffmpeg) |
| Live TTS | Gemini TTS requests and responses confirmed; a real clip went through trim, mix, level and render (AAC 48 kHz, −17 LUFS). A full live narrated video could not be completed (network timeouts, TTS quota used up); it was delivered silent with the QC warning, as designed |

## Run 2026-10-07 (short video)

| Check | Result |
|---|---|
| `npm run check` | typecheck 0 errors, lint 0 problems, all tests pass (video rendering tests use the local ffmpeg 8.0) |
| `next build` | Compiled successfully |
| Production-server smoke | `/generator` (demo) renders the *Image post* / *Short video* chooser with video available |
| Live runs | Gemini (flash-lite) + Cloudflare FLUX.2 klein + ffmpeg. Dental: every LLM stage on the real model, generated pictures passed the vision review, QC passed, 17.6 s 1080×1920 MP4. Bakery on a degraded network: one placeholder picture, unreviewed pictures, a hung LLM call retried after the 90 s timeout; still delivered with QC passed (16.1 s) |

## Run 2026-10-06

| Check | Result |
|---|---|
| `npm run check` | typecheck 0 errors, lint 0 problems, 90 tests in 28 suites pass |
| `next build` | Compiled successfully; all `/api/generations` routes built, no warnings from app code |
| Dev-server smoke | `/generator` and `GET /api/generations` → 200; `POST /api/generations` in demo mode → 401 (generating requires sign-in) |

Not verified in this run: a signed-in generation in the browser, real Cloudflare images and live LLM calls (no credentials in the session).

## Latest full run (2026-09-04)

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 problems |
| `npm run test` | 27 tests, 5 suites, 27 pass, 0 fail |
| `next build` | Compiled successfully; 11 static + all dynamic routes generated |
| Runtime smoke (`next start`, curl) | All 12 pages + deep links (`?post=`, `?trend=`, `?idea=&format=`) → 200; `/demo` → 307 to `/dashboard`; unknown route → 404; every GET/POST API route returned `{data}`; invalid body → 400 with Zod messages; no server errors logged |

Smoke-test detail: `POST /api/ai/predict` scored a sample idea 67/B with the seven-factor breakdown; `/api/ai/generate`, `/api/ai/chat`, `/api/ai/strategy`, `/api/ai/trends` returned schema-valid mock output; `/api/calendar` and `/api/competitors` accepted upserts. `POST /api/ai/config` correctly reported "No AI provider configured" because no key is set.

## Not verified

- No browser-based visual check was performed; run `npm run dev` and open http://localhost:3000 → Try Demo to review the UI.

- (2026-09-04 build session) Database seeding (`npm run db:push && npm run db:seed`) requires a reachable `DATABASE_URL`; the local PostgreSQL 18 service is running but its password was not available to this session, so the Prisma path is implemented and type-checked but not executed against a live database.
- Live LLM and image calls have been made with Gemini and Cloudflare (runs above); the Anthropic and OpenAI request shapes (including GPT-5 / o-series and Claude 4.6+ rules) are covered by stubbed-`fetch` tests. Use *Settings → AI Provider → Test connection* once a key is available.
- Shotstack rendering is tested with `fetch` stubbed, not against the live service.
