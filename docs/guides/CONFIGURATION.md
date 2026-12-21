# Configuration

All configuration is optional. With nothing set, Sitare runs in Demo Mode with offline AI.

## Environment variables

Copy `.env.example` to `.env`. Next.js loads it automatically; Prisma and the seed script load it via `dotenv`.

### Data

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | unset | PostgreSQL connection string, e.g. `postgresql://user:pass@localhost:5432/sitare`. When set and reachable, the Prisma repository is used. When unset or unreachable, the in-memory demo repository is used and a warning is logged. |
| `SITARE_FORCE_STATIC` | unset | Set to `true` to ignore `DATABASE_URL` and always use the demo dataset. |

### Authentication

Sign-up and sign-in use Supabase Auth (email + password). Signing in, onboarding and creating posts need these plus a reachable `DATABASE_URL`; without them only the read-only demo works.

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | unset | The Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | unset | The project's public anon key, used by the browser and server session clients. |
| `SUPABASE_SERVICE_ROLE_KEY` | unset | Server-only key for Supabase Storage (asset files). Never expose it to the browser. |
| `NEXT_PUBLIC_GOOGLE_AUTH` | unset | Set to `true` to show "Continue with Google" on the sign-in page. Enable the Google provider in the Supabase project first and add `<site>/auth/callback` to its redirect URLs. |

**Local development sign-in (no Supabase).** For development without a Supabase project, email/password accounts can be kept in a local file instead. Not a production auth system.

| Variable | Default | Description |
|---|---|---|
| `LOCAL_AUTH` | auto | Email/password accounts stored in `.data/local-auth.json` (scrypt) with a signed httpOnly cookie. Auto = on when `NEXT_PUBLIC_SUPABASE_URL` is unset and `NODE_ENV` is not `production`; `true`/`false` forces it. |
| `LOCAL_AUTH_SECRET` | random, stored in the auth file | HMAC secret for the session cookie. |
| `LOCAL_AUTH_FILE` | `.data/local-auth.json` | Where local accounts are stored. |

The sign-in page also offers an emailed one-tap link (Supabase magic link; it needs the project's email sending set up and `<site>/auth/callback` in the redirect URLs). Phone OTP is not offered: SMS costs money and India requires DLT registration.

Email/password sign-up sends a confirmation link that returns to `<site>/auth/callback`. In the Supabase project, set **Authentication → URL Configuration → Site URL** to the production origin and add `<site>/auth/callback` (and `<site>/auth/callback?next=/onboarding`, or `<site>/**`) to the redirect URLs; otherwise the link points at the default Site URL (often `localhost`) and verification fails. The callback accepts both the PKCE `code` flow and the `token_hash` flow, so the default or a custom email template works.

The interface language (English or Hindi) is a cookie (`sitare-locale`) set from the first onboarding screen or the language switcher; without it the browser's `Accept-Language` decides.

### Asset storage

Uploaded and generated asset files live in a storage backend (`src/lib/storage/`); the database holds only the key (`Asset.storagePath`).

| Variable | Default | Description |
|---|---|---|
| `STORAGE_DRIVER` | auto | `supabase` or `local`. If unset, `supabase` when `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, otherwise `local`. |
| `SUPABASE_STORAGE_BUCKET` | `assets` | Private bucket used by the Supabase driver. Created on the first upload if it does not exist. Files are reached only through `/api/assets/[id]/file`, which checks workspace membership and redirects to a 5-minute signed URL. |
| `STORAGE_LOCAL_DIR` | `.data/storage` | Directory used by the local driver (gitignored). Single-server development only; it does not work on serverless or multi-instance hosts. |

### AI

| Variable | Default | Description |
|---|---|---|
| `AI_PROVIDER` | auto | `anthropic`, `openai` or `gemini`. If unset, the first provider that has a key is used, in that order. |
| `AI_MODEL` | per provider | Model id, or a comma-separated list tried in order. Defaults: `claude-sonnet-5`, `gpt-5`, `gemini-3.8-flash` (see `DEFAULT_MODELS` in `src/lib/ai/types.ts`). Models are pinned rather than `-latest` aliases so their rate limits can be tracked; a retired model (404) hands over to the next in the chain. |
| `AI_FALLBACK_MODELS` | Gemini: built-in chain | Models tried after `AI_MODEL` when its quota is used up, it is retired or it stops answering; comma list, or `none`. Gemini's default: `gemini-3.8-flash`, `3.7-flash`, `3.6-flash`, `3.5-flash`, `3.5-flash-lite`, `3.1-flash-lite`. Each has its own free-tier quota, so the Flash models give ~80 requests a day before the Lite ones (500 a day each). Other providers: none. |
| `AI_FAST_MODEL` | Gemini: `gemini-3.5-flash-lite` | Where frequent, simpler tasks start (image checks, photo choice, trend matching), followed by the other cheap models and then the main chain. This keeps the small Flash quota for writing and review. |
| `AI_RATE_LIMITS` | Gemini free tier | Request budgets per model, as `model=rpm/rpd` entries (comma-separated; either side may be empty) that override or extend the built-in table, or `off`. Built in, from AI Studio (2026-10-08): `gemini-3.x-flash` 5/20, `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` 15/500, `gemini-3.8-flash-tts` 3/10. On a paid tier set `off` or raise the entries. |
| `AI_API_KEY` | unset | Generic key (or comma-separated key pool) used by whichever provider is active. Keys rotate per call, each within its own budget (see *Rate limits and key rotation* below). |
| `ANTHROPIC_API_KEY` | unset | Provider-specific key or pool. Takes precedence over `AI_API_KEY` for that provider. |
| `OPENAI_API_KEY` | unset | Same for OpenAI. |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | unset | Same for Gemini (either name). |
| `AI_BASE_URL` | provider default | Override the API base URL (e.g. an OpenAI-compatible gateway or proxy). |
| `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` / `GEMINI_BASE_URL` | provider default | Provider-specific base URL overrides. |
| `AI_FALLBACK_TO_MOCK` | `true` | When `false`, provider errors are returned to the client instead of silently using the offline mock. Useful in production to notice outages. |
| `AI_TIMEOUT_MS` | `90000` | Per-attempt LLM request timeout. A provider that stops answering is abandoned after this and retried once (then the mock is used), instead of holding a generation until the socket times out after 5 minutes. |

### Image generation

Image providers are configured separately from the LLM, so text and images can come from
different vendors. Code lives in `src/lib/ai/image/`.

| Variable | Default | Description |
|---|---|---|
| `IMAGE_PROVIDER` | auto | `cloudflare`, `huggingface` or `mock`. If unset: Cloudflare when its credentials exist, then Hugging Face when `HF_TOKEN` is set, otherwise the mock. |
| `IMAGE_MODEL` | per provider | Cloudflare default: `@cf/black-forest-labs/flux-2-klein-4b` (Apache 2.0, honours width/height). `@cf/black-forest-labs/flux-1-schnell` is cheaper but always 1024×1024. |
| `CLOUDFLARE_ACCOUNT_ID` | unset | Workers AI account id (dashboard → Workers AI → *Use REST API*). |
| `CLOUDFLARE_API_TOKEN` | unset | API token with the *Workers AI* permission. |
| `CLOUDFLARE_AI_BASE_URL` | `https://api.cloudflare.com/client/v4/accounts/{id}/ai/run` | Optional override, e.g. a Cloudflare AI Gateway URL. The model id is appended. |
| `HF_TOKEN` | unset | Hugging Face access token (free account). Optional: the default Space also runs anonymously within a small ZeroGPU quota (a few images); the token raises it. |
| `HF_IMAGE_SPACE` | `black-forest-labs/FLUX.1-schnell` | Gradio Space (id or URL) with an `/infer(prompt, seed, randomize_seed, width, height, steps)` endpoint. WebP output is converted to PNG with sharp. |
| `IMAGE_FALLBACK_TO_MOCK` | value of `AI_FALLBACK_TO_MOCK` | When `false`, image provider errors are thrown instead of returning the gradient mock. |

The Workers AI free plan includes 10,000 neurons/day: roughly 60 FLUX.2 klein 4B images at
1088×1344, or about 170 FLUX.1 schnell images. `costUsd` on each result is the list price at paid
rates, even when usage is within the free allocation.

### Video rendering

Short videos are composed by Sitare (scenes, timing, text overlays) and rendered to MP4 by a
renderer behind `src/lib/video/`. See [VIDEO_PIPELINE.md](../plans/VIDEO_PIPELINE.md).

| Variable | Default | Description |
|---|---|---|
| `VIDEO_RENDERER` | auto | `ffmpeg`, `remote` or `shotstack`. If unset (or `auto`), the render worker is used when `RENDER_WORKER_URL` and `RENDER_WORKER_TOKEN` are set, otherwise ffmpeg when it runs, otherwise Shotstack when `SHOTSTACK_API_KEY` is set. With none of them, the *Short video* option is disabled. |
| `RENDER_WORKER_URL` | unset | URL of the render worker on Cloud Run (see [CLOUD_RUN_RENDER.md](CLOUD_RUN_RENDER.md)). Needs Supabase storage. |
| `RENDER_WORKER_TOKEN` | unset | Secret the worker was deployed with; sent as a bearer token. Both worker variables are needed. |
| `VIDEO_RENDER_FALLBACK` | on | When the worker fails, render with local ffmpeg instead if there is one; `off` fails the render. |
| `FFPROBE_PATH` | next to `FFMPEG_PATH`, else `ffprobe` on `PATH` | ffprobe binary, used to read uploaded video clips (length, size, rotation) and to take poster frames. Without it the browser's own measurements are used. |
| `FFMPEG_PATH` | `ffmpeg` on `PATH`, else the bundled `ffmpeg-static` | Path to the ffmpeg binary (any build with libx264, the zoompan, xfade and overlay filters; ffmpeg 6+). When it is unset and no `ffmpeg` runs, the static build that ships in `node_modules/ffmpeg-static` is used, which is how videos render on Vercel. |
| `VIDEO_DAILY_LIMIT` | no limit | Videos that can be started per UTC day, all workspaces together (new videos and new versions both count). Over it, the request gets a 429 with a plain message and image posts keep working. Sized to the free image allowance: a video uses about 6 pictures, Cloudflare's free tier gives about 60 a day. |
| `VIDEO_DAILY_LIMIT_PER_WORKSPACE` | no limit | The same, for one workspace. |
| `GENERATION_HANDOFF` | off | `1` lets a video run in pieces: before a stage that needs more time than the run has left (pictures and composition ask for 120 s each) it saves its progress and pauses, and the next poll of the job (`GET /api/generations/[id]`, every 1.5 s from the generator) carries on in a fresh request with a full budget. Needed on Vercel Hobby, whose 300 s limit a whole video can exceed; leave off on Docker/VM installs. Progress only advances while the owner has the page open. |
| `VIDEO_SCENE_CONCURRENCY` | 4 | Scenes of a video drawn at once. `6` draws a typical video in one wave instead of two, saving about 35 s on Cloudflare. Videos only. |
| `VIDEO_IMAGE_ATTEMPTS` | 3 | Pictures drawn per scene before the best is kept. `1` never redraws a scene the vision check disliked (saves ~35 s plus a review per redraw); the final quality check still runs. Videos only. |
| `VIDEO_KEEP_LAST` | keep all | How many generated videos each workspace keeps. When a new video is saved, older generated videos (including editor renders) are deleted, file and row, so the free Supabase plan (1 GB) does not fill up. Uploaded videos and videos with a publication are never deleted. |
| `VIDEO_VOICEOVER_DAILY_LIMIT` | no limit | Only the first N videos started each UTC day (all workspaces) are narrated; later ones are silent, and their quality check says why. A video uses about 5 TTS calls and Gemini's free tier allows about 10 a day per model. Failed and regenerated videos count. |
| `GENERATION_BUDGET_MS` | `270000` | Time budget of one run, kept inside the host's function limit (Vercel: 300 s). ffmpeg is stopped 30 s before it ends, and a quality retry that cannot finish in what is left is skipped: the video is delivered with its report. |
| `VIDEO_RENDER_PRESET` | `veryfast` | x264 preset. `ultrafast` renders ~2× faster with larger files (used by the tests). |
| `SHOTSTACK_API_KEY` | unset | Key for Shotstack's Edit API (hosted rendering). Needs storage that can sign URLs (Supabase); local storage cannot. |
| `SHOTSTACK_ENV` | `stage` | `stage` is Shotstack's free sandbox (watermarked output); `v1` is production, billed per rendered minute. Use the key that matches the environment. |

### Voiceover (text-to-speech)

Videos are narrated when a TTS provider is configured; otherwise they are silent. Code lives in
`src/lib/ai/speech/` (provider-agnostic, like the LLM and image layers).

| Variable | Default | Description |
|---|---|---|
| `TTS_PROVIDER` | auto | `gemini` or `none`. If unset, Gemini is used when a key is available (`TTS_API_KEY`, else `GEMINI_API_KEY`/`GOOGLE_API_KEY`). `none` keeps videos silent. |
| `TTS_API_KEY` | Gemini key | Key for the TTS provider; lets the voice use a different (e.g. paid) key from the LLM. The first key of a comma-separated pool is used. |
| `TTS_MODEL` | `gemini-3.8-flash-tts` | Gemini TTS model. It reads its whole input aloud and rejects system instructions, so Sitare sends only the words. |
| `TTS_FALLBACK_MODELS` | `gemini-3.8-flash-lite-tts` | TTS models tried when the main one's quota is used up (comma list or `none`). |
| `TTS_VOICE` | by brand tone | A Gemini prebuilt voice name that overrides the tone mapping (a brand's own choice in Settings still wins) (professional → Charon, friendly → Achird, educational → Sadaltager, witty → Puck, inspiring → Sulafat, urgent → Fenrir). |

Each video makes one TTS call per scene plus one for the closing card (4–6 calls, ~10 s each). The
free tier allows 3 TTS requests a minute and 10 a day per project and model, so on one key a
narrated video waits about a minute for its last lines and the day's quota covers about 2 videos.
More keys (from different projects) and the Lite TTS model add capacity. TTS calls use the same
budgets and key rotation as LLM calls. If any line still fails, the whole video stays silent and
quality check says why.

**Per-brand voice.** Settings → Business & brand has a *Video voice* select (30 Gemini voices, or
*Match the tone*). Order of precedence: the brand's voice, then `TTS_VOICE`, then the voice for the
brand tone. The voice list is `src/lib/ai/speech/voices.ts`; the choice is stored in
`Workspace.ttsVoice` (empty = by tone).

### WhatsApp Business API for patient follow-ups (flag `retention`, opt-in)

Customer Follow-ups works without any of this: the owner taps "Open in WhatsApp". When a provider is
configured, a clearly labelled **Send via API** button appears next to it. See docs/plans/RETENTION.md for the rules
it enforces. One adapter exists (Twilio WhatsApp) plus a `mock`; others (Meta Cloud API, Gupshup, WATI) can be added
behind `WhatsAppProvider` in `src/lib/retention/providers`.

| Variable | Default | Description |
|---|---|---|
| `WHATSAPP_PROVIDER` | off | `twilio` or `mock`. Unset or `none` turns API sending off, even if Twilio credentials exist. `mock` sends nothing (a number ending `0000` fails, for testing) and is not for production. |
| `TWILIO_ACCOUNT_SID` | none | Twilio Account SID. |
| `TWILIO_AUTH_TOKEN` | none | Twilio Auth Token; it authenticates sends and signs webhook calls. |
| `WHATSAPP_FROM` | none | The business's WhatsApp sender number with country code (`+14155238886`, `whatsapp:+14155238886` and `14155238886` are the same). |
| `WHATSAPP_WEBHOOK_URL` | none | The public https URL of `/api/retention/webhook`. Sent to Twilio as each message's status callback and used to verify signatures (Twilio signs the exact URL it called). Without it every webhook call is refused. Also enter it as the sender's "when a message comes in" URL in the Twilio console so STOP replies arrive. |
| `WHATSAPP_TEMPLATE_<KIND>[_<LANG>]` | none | The approved template for `APPOINTMENT`, `FOLLOWUP`, `RECALL` or `REVIEW`, optionally per language (`_EN`, `_HI`); the language-specific one wins. Twilio: the Content SID (`HX...`). Variables are `{{1}}` first name, `{{2}}` business, `{{3}}` treatment (`-` when empty), `{{4}}` date or time (`-` when none), or for `REVIEW` the Google review link. With no template, the message goes as free-form text, which WhatsApp delivers only within 24 hours of the person's last message to the business; outside that window the send fails and is logged as failed. |
| `TWILIO_BASE_URL` | `https://api.twilio.com` | Override for tests or a proxy. |
| `WHATSAPP_WEBHOOK_SECRET` | `mock-secret` | Mock provider only: the key its test webhooks are signed with. |

- Business-initiated messages (reminders, follow-ups, check-ins) need **templates approved by WhatsApp**; create them in the
  provider's console and set the variables above. Sitare does not submit templates.
- The adapter follows Twilio's documented REST API and has **never been run against a live account**, only against stubbed
  responses. Try it with the Twilio WhatsApp sandbox first.
- All workspaces on a deployment share one sender number, so a STOP sent to it opts that phone number out in every workspace.
- Needs `npm run db:deploy` for migration `20261014090000_add_retention_whatsapp_api` when using PostgreSQL.

### WhatsApp marketing campaigns (flag `whatsappMarketing`, opt-in)

Bulk, consent-gated campaigns through Meta's WhatsApp Cloud API. Separate from the Twilio-based follow-ups above.
Full guide: [WHATSAPP_MARKETING.md](WHATSAPP_MARKETING.md). Unset `WHATSAPP_MARKETING_PROVIDER` and the page only shows setup guidance.

| Variable | Default | Purpose |
|---|---|---|
| `WHATSAPP_MARKETING_PROVIDER` | off | `meta` (real) or `mock` (offline, sends nothing, for development and tests). |
| `WHATSAPP_TOKEN_KEY` | none | Encrypts stored WhatsApp access tokens (`openssl rand -base64 32`). Required to connect an account. |
| `META_APP_SECRET` | none | Verifies webhook signatures. Without it the webhook refuses every call. |
| `META_WEBHOOK_VERIFY_TOKEN` | none | Answers Meta's webhook subscribe handshake. |
| `META_APP_ID` | none | Embedded Signup only. |
| `META_GRAPH_VERSION` | `v23.0` | Graph API version; check Meta's changelog for the one to use. |
| `META_GRAPH_URL` | `https://graph.facebook.com` | Override for tests or a proxy. |
| `WHATSAPP_PRICE_PER_MESSAGE` | none | Your per-message rate; enables cost estimates and the "actual charges" figure. Unset: no cost is shown. |
| `WHATSAPP_PRICE_CURRENCY` | `INR` | Currency label for that rate. |

- Needs `npm run db:deploy` for migration `20261019090000_add_whatsapp_marketing` when using PostgreSQL.
- `/api/cron/whatsapp` (every minute in `vercel.json`, authorised by `CRON_SECRET`) sends queued messages in bounded batches and starts scheduled campaigns.
- Meta's own messaging rules, account restrictions and rate limits still apply; Sitare adds no plan-based limits.

### Publishing (flag `publishing`)

Finished posts and videos can be published to social platforms through a provider layer
(`src/lib/publish/`, provider-agnostic like the AI layers). Ayrshare (an aggregator) is the default;
direct Instagram (Meta Graph API) and YouTube (Data API v3) adapters sit behind the same interface
and are chosen with `PUBLISH_PROVIDER` (see *Direct publishing* below).

| Variable | Default | Description |
|---|---|---|
| `PUBLISH_PROVIDER` | auto | `ayrshare`, `meta`, `youtube`, `direct`, `mock` or `none`. If unset, Ayrshare is used when `AYRSHARE_API_KEY` is set; otherwise publishing is off. `meta`, `youtube` and `direct` are never chosen automatically and need their app credentials (below). `mock` posts to a fake URL for demos and tests and is never chosen automatically. |
| `AYRSHARE_API_KEY` | none | The Ayrshare API key (Primary Profile). Without a workspace Profile Key, posts go to the accounts linked to this profile. |
| `AYRSHARE_BASE_URL` | `https://api.ayrshare.com/api` | Override for tests or a proxy. |
| `AI_SECRETS_KEY` | none | Encrypts the AI provider keys an Owner stores per workspace (Settings → AI provider; AES-256-GCM, separate from `SOCIAL_TOKEN_KEY`). Generate with `openssl rand -base64 32`. Without it the form is disabled and saving a key is refused (nothing is stored in the clear); if it is removed or changed, stored keys cannot be read and AI calls for that workspace fail with a message asking the owner to enter them again, instead of using another key. |
| `AI_ALLOW_BROWSER_KEYS` | `false` (always on when `NODE_ENV=development`) | When `true`, a key in the browser's `x-sitare-ai-key` header overrides a workspace key. Leave off in production. |
| `SOCIAL_TOKEN_KEY` | none | Encrypts stored provider secrets (AES-256-GCM) and signs the OAuth `state`. Generate with `openssl rand -base64 32`. Required to store a workspace's Profile Key or OAuth tokens; changing it makes stored secrets unreadable (enter or connect them again). |
| `META_APP_ID`, `META_APP_SECRET` | none | The Meta app (Instagram API with Instagram Login) behind `meta` / `direct`. |
| `META_GRAPH_VERSION` | `v23.0` | Graph API version used for `graph.instagram.com` calls. Meta retires old versions; bump it when the default nears its end of life. |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | none | The Google Cloud OAuth client (Web application) behind `youtube` / `direct`. |
| `APP_BASE_URL` | request origin | Origin used to build the OAuth redirect URIs, e.g. `https://app.example.com`. Set it in production: the redirect URI must match the one registered with the platform exactly. |

- Each business links its own accounts in Ayrshare and (Business plan) enters its **Profile Key**
  in Settings → Connections; the key is stored encrypted and never sent to the browser.
- The platform downloads the file itself, so publishing needs files in **Supabase storage** (signed
  URLs); local storage cannot be published.
- Ayrshare's prices and plan limits (videos need a paid plan) are vendor-published; check them.
  The adapter follows the documented API but has not been run against a live account.
- Instagram, YouTube and TikTok apps that publish directly need their own review or audit
  (Meta App Review; Google's compliance audit lifts the private-only upload limit; TikTok's audit
  lifts the 5-users, private-only limit). An aggregator carries that.

#### Direct publishing: Instagram and YouTube (`PUBLISH_PROVIDER=meta|youtube|direct`)

> **Never run against a live account.** The adapters (`src/lib/publish/providers/meta.ts`,
> `youtube.ts`) are written strictly to Meta's and Google's documentation and tested with a stubbed
> `fetch` only. Expect to fix details (permission names, metric availability, error shapes) on the
> first real run. Neither works for real businesses until the platform has reviewed your app, below.

`meta` posts to Instagram, `youtube` to YouTube, `direct` to either by the post's platform
(Facebook, LinkedIn and TikTok are not supported directly; use Ayrshare for those). Each business
connects its own accounts in **Settings -> Publishing** (owner only) with the *Connect Instagram* /
*Connect YouTube* buttons, which run OAuth. The tokens are stored as one JSON document encrypted
with `SOCIAL_TOKEN_KEY` in `SocialConnection` (provider `meta`, `youtube` or `direct`, whichever is
configured; no schema change). Access tokens are renewed automatically and the renewed value is
stored again; a revoked connection fails the publish with a "connect again" message.

Redirect URIs to register (replace the origin with `APP_BASE_URL`):

| Platform | Redirect URI |
|---|---|
| Instagram | `https://app.example.com/api/social/oauth/instagram/callback` |
| YouTube | `https://app.example.com/api/social/oauth/youtube/callback` |

**Instagram (Meta).** Create a Meta app with the *Instagram API with Instagram Login* product and
use its Instagram app id and secret as `META_APP_ID` / `META_APP_SECRET`. Permissions requested:
`instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_insights`.
The Instagram account must be a professional (Business or Creator) account.
- Flow: `POST /{ig-user-id}/media` (a container: `image_url`, or `media_type=REELS` + `video_url`),
  poll `status_code` until `FINISHED` (up to about 2.5 minutes), then `POST /{ig-user-id}/media_publish`.
  Insights: `reach`, `views`, `likes`, `comments`, `shares`, `saved`, and `ig_reels_avg_watch_time` for Reels.
- The tokens last 60 days and are renewed once they have under 10 days left (whenever a publish or the
  insights sync runs). A connection nobody uses for 60 days lapses and has to be connected again.
- **No scheduling.** Instagram's API cannot schedule posts, so a scheduled publication fails with a
  clear message; publish now, or use Ayrshare. There is also no idempotency key, so the publish step is
  never retried after a dropped connection (a failed publication can be published again by hand).
- Instagram downloads the file from the signed storage URL, so it must be a public HTTPS image
  or video that Instagram accepts (see Meta's media specifications).
- Review: using the app with accounts other than its own admins/testers needs **App Review** for the
  three permissions (advanced access) and Meta **business verification**.

**YouTube (Google).** Create a Google Cloud project, enable *YouTube Data API v3* and *YouTube
Analytics API*, and create an OAuth client of type *Web application* (`YOUTUBE_CLIENT_ID` /
`YOUTUBE_CLIENT_SECRET`). Scopes requested: `youtube.upload`, `youtube.readonly`,
`yt-analytics.readonly`; consent is offline with `prompt=consent` so Google issues a refresh token.
- Flow: the video is downloaded from the signed URL into memory (Shorts are small), then uploaded with the
  resumable protocol (`videos.insert`); a dropped upload asks the session how far it got and
  continues. A vertical video of 3 minutes or less is a Short; `#Shorts` is added to the description.
  Images cannot be published to YouTube. Scheduling works: the video is uploaded private with `status.publishAt`.
- Insights: `videos.list` (views, likes, comments) and YouTube Analytics (shares, average view
  duration, about two days behind). YouTube reports no reach or saves, so reach falls back to views and saves are 0.
- **Quota:** `videos.insert` costs 1,600 units of the default 10,000 per day, about six uploads a day
  for the whole project. Request more quota from Google if needed.
- Review: the `youtube.upload` and `yt-analytics.readonly` scopes are sensitive, so the OAuth consent
  screen needs Google's **app verification** (until then only listed test users can connect, and
  refresh tokens issued in testing mode expire after 7 days). Videos uploaded through an API project
  that has not passed Google's **API compliance audit** are locked to private.

### Background music

Videos get a quiet instrumental bed that lowers by 14 dB whenever a line is spoken, when a music
provider is configured and the brand's *Background music* switch (Settings, default on) is on.
Code lives in `src/lib/ai/music/` (provider-agnostic, like speech) and `src/lib/audio/music-bed.ts`
(looping, levelling, fades and ducking, mixed into the one narration track so ffmpeg and Shotstack
need no changes).

| Variable | Default | Description |
|---|---|---|
| `MUSIC_PROVIDER` | auto | `elevenlabs`, `mock` or `none`. If unset, ElevenLabs is used when a key is available. `mock` is a synthesized local pad for offline runs and tests and is never chosen automatically. |
| `MUSIC_API_KEY` | `ELEVENLABS_API_KEY` | Key for the music provider. |
| `MUSIC_MODEL` | `music_v1` | ElevenLabs Music model (`music_v1`, `music_v2`, `music_v2_5`). |
| `MUSIC_BASE_URL` | provider default | Regional or proxy endpoint. |

- A track is generated per brand **tone** and length bucket (20–60 s, in 10 s steps) and stored
  under `_music/` in the storage backend, so later videos reuse it at no cost. Roughly $0.15 per
  generated minute at ElevenLabs' published list price (vendor-stated; check the current price).
- **Licensing:** the track's usage rights follow the ElevenLabs plan of the account that generated
  it. Third-party summaries say self-serve plans exclude film, TV and games; we have not verified
  ElevenLabs' current terms, so read your plan's terms before relying on it for paid advertising.
  Quality check shows the licence line with each video.
- Music is never a reason to fail a video: if the provider is off or errors, the video is made
  without it and quality check warns. With no voiceover but music, the video has music only.

### AI hero clip for videos

Code lives in `src/lib/ai/video/` (provider-agnostic, like music and speech). One clip animates the opening
scene's picture; every other scene keeps its picture and camera motion. A clip costs real money, so it is
never on by a key alone: the server names a provider **and** the request asks for it (`heroClip`, see
[API](../reference/API.md)).

| Variable | Default | Description |
|---|---|---|
| `VIDEO_CLIP_PROVIDER` | off | `veo`, `mock` or `none`. Unset means no clips. `mock` is a local push-in over the picture for offline runs and tests. |
| `VIDEO_CLIP_API_KEY` | `GEMINI_API_KEY` | Key for Veo through the Gemini API. |
| `VIDEO_CLIP_MODEL` | `veo-3.0-fast-generate-001` | Veo model. |
| `VIDEO_CLIP_BASE_URL` | provider default | Proxy or regional endpoint. |
| `VIDEO_CLIP_USD_PER_SEC` | `0.15` | Price per generated second, for cost tracking only (vendor list price, unverified). |

- Veo makes 4, 6 or 8 second clips; the pipeline asks for the scene's length, capped at 6 s. A clip is made once
  and kept with the generation, so editing text or re-composing does not pay again.
- One attempt only: a started clip is billed, so a failed one is not retried. If it fails (or the picture is
  only the offline placeholder), the scene keeps its picture and the reason is stored on the scene
  (`heroClipError`).
- Not verified against a live key. The Veo request and polling follow Google's REST reference and are covered
  by stubbed-`fetch` tests only.

### Post composition

| Variable | Default | Description |
|---|---|---|
| `FONT_CACHE_DIR` | `.data/fonts` | Disk cache for brand fonts. The composer fetches each brand font (and a Noto Sans family for non-Latin text) as TTF from Google Fonts on first use and keeps it in memory and here. Without network access the bundled fallback font is used and quality check warns. A read-only filesystem only loses the disk cache. |

LLM stage cost (`StageRecord.costUsd`) is estimated from the provider's reported token usage at
list prices in `src/lib/ai/pricing.ts` (Gemini 3.x added 2026-10-07); unknown models, and models
without a published price such as `gemini-3.5-flash-lite`, count as $0. Update the table when
prices change.

### Rate limits and key rotation

Every LLM and TTS call goes through a budget per provider, key and model (`src/lib/ai/quota.ts`):

- **Before a call:** the client picks a key that still has room in this minute and this day,
  round-robin across the pool. If every key is full for the minute, it waits briefly (up to 12 s;
  the last model in the chain up to 65 s); if every key is out for the day, the call moves to the
  next model in the chain.
- **After a 429:** the provider's answer is respected. Gemini's body says whether the daily or
  per-minute quota ran out and when to retry, and that key is blocked for that model until then.
  Daily quotas reset at midnight Pacific time.
- **Counts are per server process:** a restart starts from zero, and on serverless every instance
  counts separately. The provider's own 429s keep it correct anyway.
- **More keys only help across projects.** Gemini limits each Google Cloud *project*, so add keys
  from different projects (each AI Studio project gets its own quota):
  `GEMINI_API_KEY=key-from-project-a,key-from-project-b,key-from-project-c`. Keys from the same
  project share one budget.
- **What a key pool buys on the free tier:** each key adds about 20 requests a day per Flash model
  (80 across the four in the chain), 500 per Flash-Lite model and 10 per TTS model.
  - **Writing and review** (script, storyboard, copy review) take 3–5 Flash calls per post or video,
    so one key covers roughly 15–20 a day before Flash-Lite takes over.
  - **Image checks and photo choice** run on Flash-Lite from the start.
  - **Voice:** about 2 narrated videos a day per TTS model, so ~4 with the Lite voice fallback.
- **Usage so far:** `GET /api/ai/config` lists the model chains and today's usage per model.

### Trend fetcher

See `docs/reference/ARCHITECTURE.md` → *Trend ingestion*.

| Variable | Default | Description |
|---|---|---|
| `CRON_SECRET` | unset | Required by `/api/cron/trends/*`. Vercel Cron sends it as `Authorization: Bearer …` automatically when the variable is set on the project. Unset = the routes always answer 401. |
| `TRENDS_DEFAULT_COUNTRY` | `IN` | Country whose trends are fetched (ISO 3166-1 alpha-2). Indian state and city regions are added from workspace service areas (or free-text locations) only when this is `IN`. |
| `CALENDARIFIC_API_KEY` | unset | Enables official holiday signals (free tier: 500 calls/month, attribution required). Unset = that source is skipped; Sitare's own festival calendar (`festivals`) works without it. |
| `TRENDS_GDELT_MAX_QUERIES` | `4` | News queries (one per industry) per fetch run. GDELT allows one request every 5 seconds, so each extra query adds ~5.5 s; queries that would run past the fetch run's 40 s budget are not started. |
| `TRENDS_GDELT_ENABLED` | unset | Opt-in: GDELT answers HTTP 429 to most clients; Google News covers the same need. |
| `YOUTUBE_API_KEY` | unset | Turns the YouTube `mostPopular` source on (1 quota unit per call). |
| `TRENDS_GOOGLE_DISABLED`, `TRENDS_GOOGLE_NEWS_DISABLED`, `TRENDS_AUTOCOMPLETE_DISABLED`, `TRENDS_REDDIT_DISABLED`, `TRENDS_YOUTUBE_DISABLED`, `TRENDS_FESTIVALS_DISABLED`, `TRENDS_WEATHER_DISABLED` | unset | Set to `true` to switch a source off. |
| `EDITOR_MEMES_SCRAPE_DISABLED` | unset | Set to `true` to stop the Video Studio from reading Indian meme communities on Reddit; meme ideas are then ranked by business fit only. |
| `EDITOR_MEME_FACES_DISABLED` | unset | Set to `true` to stop the Video Studio from looking up famous meme pictures (film and TV stills) on Bing Images; meme ideas then show their captions only. See the rights note in docs/plans/VIDEO_EDITOR.md before turning it on for customers. |

### Co-worker, customers and demo writes

| Variable | Default | Description |
|---|---|---|
| `WEB_SEARCH_PROVIDER` | auto | `tavily`, `brave` or `none`. If unset, the first provider with a key is used, else none. Used by the Business Co-worker; without it the co-worker relies on the curated industry playbooks and workspace data. |
| `TAVILY_API_KEY` | unset | Tavily search API key (free tier available). |
| `BRAVE_SEARCH_API_KEY` | unset | Brave Search API subscription token. |
| `NEXT_PUBLIC_SITE_URL` | request origin | Public base URL used in customer portal links (`/c/<token>`) sent over WhatsApp/SMS and in WhatsApp tracking links on posts (`/w/<code>`). Set it in production behind proxies: a tracking link is copied once and must keep working. |
| `SITARE_DEMO_GENERATION` | auto | `true`/`false`: whether demo visitors may use the write-type features that only touch in-memory data (co-worker, customers, stock, appointments, plan switching; all behind flags that are off for the MVP). Auto = allowed only while the in-memory dataset is active. |

### Runtime

| Variable | Description |
|---|---|
| `PORT` | Port for `next start` (Next.js convention). |
| `NODE_ENV` | Set by Next.js. In non-production the Prisma client is cached on `globalThis` to survive hot reloads. |

## How the AI provider is resolved

Sitare is deliberately **not** bound to one LLM. For every AI request, `resolveProviderConfig()` in `src/lib/ai/config.ts` picks the configuration in this order:

1. **Per-request overrides** — headers sent by the browser from *Settings → AI Provider*:
   `x-sitare-ai-provider`, `x-sitare-ai-model`, `x-sitare-ai-key`, `x-sitare-ai-base-url`.
   If the header provider has no key in the header, the matching env key is used. Once the workspace
   has a stored key (next item) for the provider in use, the header's key and base URL are **ignored**
   (the provider and model headers still choose among stored providers), except in development or with
   `AI_ALLOW_BROWSER_KEYS=true`. Kept for the demo and for trying providers.
2. **Workspace key** — an Owner stores a Claude, OpenAI or Gemini key in *Settings → AI provider → Workspace keys*.
   It is encrypted with `AI_SECRETS_KEY`, bound to the workspace and provider, never sent back to the browser (only
   "set" and the last 4 characters), and used for everyone in the workspace, including the background generation
   pipeline. With no provider header, the environment's `AI_PROVIDER` is used if the workspace has a key for it, else
   the first stored of Claude, OpenAI, Gemini. It only ever goes to the provider's own endpoint (or the server's `*_BASE_URL`).
   The route resolves it (`resolveAIOverrides` in `src/lib/ai/workspace-secrets.ts`) before calling the AI layer.
3. **Environment** — `AI_PROVIDER` or auto-detection from whichever key exists.
4. **Mock** — deterministic, data-derived output. Also used as a fallback when a real call fails (unless `AI_FALLBACK_TO_MOCK=false`).

Every response carries `meta.provider`, `meta.model`, `meta.mock` and `meta.latencyMs` so the UI can show which path was taken (the *AI badge*). When a fallback happened, `meta.fallbackReason` contains the provider error.

### Key rotation and pooling

Any key field may contain several keys separated by commas: `key1,key2,key3`.

- Keys are used round-robin.
- A key that returns **429 / 503 / 529** is put on a 45-second cooldown; **401 / 403** → 10 minutes; other failures → 15 seconds.
- Each request attempts up to two keys before giving up (then the mock fallback applies).
- Success resets a key's failure count.
- `GET /api/ai/config` reports `keyCount` and a masked `keyHint` — raw keys are never returned.

The pool is per process and per provider+key-string, held in memory (`src/lib/ai/config.ts`). It is intentionally simple; a shared store (Redis) would be needed for multi-instance deployments with strict rate limits.

### Settings page semantics

- This is the *Browser key (demo and development)* section; production keys belong in *Workspace keys* (server-side, above).
- Values are stored in the browser under `localStorage["sitare.ai.settings"]` (`provider`, `model`, `apiKey`, `baseUrl`).
- They are attached as headers by `aiHeaders()` in `src/lib/ai/browser.ts` on every AI call from the UI.
- The server never persists them. Clearing site data or *Settings → Reset local data* removes them.
- Provider `auto` sends no provider header, so the server's env configuration applies. Provider `mock` forces offline output even if env keys exist.

### Testing a provider

*Settings → AI Provider → Test connection* calls `POST /api/ai/config`, which sends a one-token prompt with a single attempt and returns `{okay, provider, model, latencyMs, reply}` or `{okay:false, error}`. Errors include the provider's HTTP status and the first 300 characters of its message.

## Provider adapters

Each provider is a small `fetch` implementation of the `AIProvider` interface in `src/lib/ai/providers/`:

| Provider | Endpoint | Notes |
|---|---|---|
| `anthropic` | `POST {base}/v1/messages` (`anthropic-version: 2023-06-01`) | System prompt passed as `system`; JSON tasks add "reply with the JSON object only" to it. No assistant prefill: Claude 4.6 and later reject a conversation that ends with an assistant turn. |
| `openai` | `POST {base}/chat/completions` | Uses `response_format: {type: "json_object"}` for JSON tasks and `max_completion_tokens`. Reasoning models (`gpt-5*` except `-chat` variants, `o1`/`o3`/`o4*`) get no `temperature` (they reject anything but the default), `reasoning_effort: "low"` and 8192 tokens of headroom (reasoning counts against the cap); JSON cut off by the cap is reported as truncated. Works with any OpenAI-compatible server via `OPENAI_BASE_URL`. |
| `gemini` | `POST {base}/models/{model}:generateContent` (`x-goog-api-key`) | Uses `systemInstruction` and `responseMimeType: application/json`. Thinking models (2.5+, aliases) get 8192 tokens of headroom. The reply's `modelVersion` is reported as the model, so `-latest` aliases are priced as the model that answered. |

To add a provider, see [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md#adding-an-ai-provider).

Image providers implement `ImageProvider` in `src/lib/ai/image/providers/` and are called only
through `generateImage()` (timeout, retries on 429/5xx, mock fallback):

| Provider | Endpoint | Notes |
|---|---|---|
| `cloudflare` | `POST {base}/{model}` (`Authorization: Bearer`) | FLUX.2 models take multipart form data (`prompt`, `width`, `height`; size rounded to multiples of 16, 256–1920). FLUX.1 schnell takes JSON (`prompt`, `steps`). The returned base64 image is sniffed for its real format and size. |
| `mock` | none | Deterministic diagonal gradient PNG at the requested size, using the request palette. |

Adding Gemini or OpenAI images: add the name to `ImageProviderName` and `DEFAULT_IMAGE_MODELS`
(`types.ts`), write `providers/<name>.ts`, register it in `generate.ts`, and add its credential
check in `config.ts`. Callers do not change.

## Browser storage keys

| Key | Contents |
|---|---|
| `sitare.ai.settings` | AI provider overrides (see above) |
| `sitare.calendar.items` | Calendar overrides `{items, deleted}` merged over server data |
| `sitare.chat.messages` | AI Strategist conversation |
| `sitare.sidebar.collapsed` | Sidebar state |
| `sitare.theme` | `dark` / `light` |

All are cleared by *Settings → Data → Reset local data*.

## Cookies

| Cookie | Purpose |
|---|---|
| `sitare_local_session` | Local development sign-in only (`LOCAL_AUTH`): `userId.expiry.hmac`, httpOnly, 30 days. |
| `sitare_mode` | Set to `demo` by `/demo`; the shell shows the Demo badge. No authentication is attached to it in the MVP. |

## Plan payments (billing)

Plan payments by UPI QR, confirmed by a billing admin. Variables `BILLING_UPI_ID`, `BILLING_PAYEE_NAME`,
`BILLING_UPI_QR_IMAGE`, `BILLING_ADMIN_EMAILS`, `BILLING_GST_PERCENT`, `BILLING_GRACE_DAYS` and
`BILLING_REMINDER_DAYS` are described in [BILLING.md](BILLING.md).

## Partner usage report

`/usage` (and `/api/usage/export` for a CSV) shows, per workspace, the account creation date, members, people who
made content in the last 28 days, actions per week for the last four weeks, lifetime counts (posts, photos, customers,
follow-ups, campaigns) and the last active date. It is read-only (SELECTs only) and reads across every workspace through the
server's database connection, so it is off by default.

| Variable | Default | Description |
|---|---|---|
| `USAGE_ADMIN_EMAILS` | unset | Comma-separated emails (case-insensitive) of signed-in users who may open the report. Unset or empty = nobody; everyone else, signed in or not, gets 404. Sign up with each listed email first so nobody else can register it. |
| `USAGE_TEAM_EMAILS` | unset | Comma-separated owner emails (case-insensitive) whose workspaces are flagged "demo or team" and hidden unless `?all=1`. The demo workspace is always flagged. Unset = only the demo workspace. Not tied to `USAGE_ADMIN_EMAILS`, so an admin can own a real partner's workspace. |

Query options: `?asof=YYYY-MM-DD` (as of the end of that day, India time), `?anon=1` (names, emails and city replaced by "Partner A, B, ..." for
screenshots), `?noemail=1` (keep names, cities and figures, hide only the owner emails; ignored with `anon=1`), `?all=1` (include demo and team accounts). "Active" means the business created something; sign-ins and page views are
not recorded in the app database (Supabase Auth keeps `last_sign_in_at`, see `docs/phase-2/03_Design_Partners.md`).
