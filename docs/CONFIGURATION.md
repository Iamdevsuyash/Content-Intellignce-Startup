# Configuration

All configuration is optional. With nothing set, Sitare runs in Demo Mode with offline AI.

## Environment variables

Copy `.env.example` to `.env`. Next.js loads it automatically; Prisma and the seed script load it via `dotenv`.

### Data

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | unset | PostgreSQL connection string, e.g. `postgresql://user:pass@localhost:5432/sitare`. When set and reachable, the Prisma repository is used. When unset or unreachable, the in-memory demo repository is used and a warning is logged. |
| `SITARE_FORCE_STATIC` | unset | Set to `true` to ignore `DATABASE_URL` and always use the demo dataset. |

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
| `AI_MODEL` | per provider | Model id passed to the provider. Defaults: `claude-sonnet-5`, `gpt-5`, `gemini-2.5-flash` (see `DEFAULT_MODELS` in `src/lib/ai/types.ts`). |
| `AI_API_KEY` | unset | Generic key (or comma-separated key pool) used by whichever provider is active. |
| `ANTHROPIC_API_KEY` | unset | Provider-specific key or pool. Takes precedence over `AI_API_KEY` for that provider. |
| `OPENAI_API_KEY` | unset | Same for OpenAI. |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | unset | Same for Gemini (either name). |
| `AI_BASE_URL` | provider default | Override the API base URL (e.g. an OpenAI-compatible gateway or proxy). |
| `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` / `GEMINI_BASE_URL` | provider default | Provider-specific base URL overrides. |
| `AI_FALLBACK_TO_MOCK` | `true` | When `false`, provider errors are returned to the client instead of silently using the offline mock. Useful in production to notice outages. |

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

### Composer, web search and customer links

| Variable | Default | Description |
|---|---|---|
| `COMPOSER_REMOTE_FONTS` | `true` | `false` stops the composer fetching brand fonts from Google Fonts (uses the bundled font). |
| `WEB_SEARCH_PROVIDER` | auto | `tavily`, `brave` or `none`. If unset, the first provider with a key is used, else none. Used by the Business Co-worker; without it the co-worker relies on the curated industry playbooks and workspace data. |
| `TAVILY_API_KEY` | unset | Tavily search API key (free tier available). |
| `BRAVE_SEARCH_API_KEY` | unset | Brave Search API subscription token. |
| `NEXT_PUBLIC_SITE_URL` | request origin | Public base URL used in customer portal links (`/c/<token>`) sent over WhatsApp/SMS. Set it in production behind proxies. |
| `SITARE_DEMO_GENERATION` | auto | `true`/`false`: whether signed-out demo visitors may generate posts and try customer features. Auto = allowed only while the in-memory dataset is active. |

### Live trend sources (all optional)

Every trend source works without keys; these switch a source to its official API. See
[TREND_PIPELINE.md](TREND_PIPELINE.md).

| Variable | Description |
|---|---|
| `YOUTUBE_API_KEY` | YouTube Data API v3 key: Shorts by view count this week instead of the public search page. |
| `IG_ACCESS_TOKEN`, `IG_USER_ID` | Instagram Graph API (Business/Creator account linked to a Facebook Page, `instagram_basic`): Hashtag Search top media with likes and captions. |
| `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | Reddit app (script type): OAuth API with scores and comment counts instead of throttled RSS. |

### Local development sign-in

| Variable | Default | Description |
|---|---|---|
| `LOCAL_AUTH` | auto | Email/password accounts stored in `.data/local-auth.json` (scrypt) with a signed httpOnly cookie. Auto = on when `NEXT_PUBLIC_SUPABASE_URL` is unset and `NODE_ENV` is not `production`; `true`/`false` forces it. Not a production auth system. |
| `LOCAL_AUTH_SECRET` | random, stored in the auth file | HMAC secret for the session cookie. |
| `LOCAL_AUTH_FILE` | `.data/local-auth.json` | Where local accounts are stored. |

### Runtime

| Variable | Description |
|---|---|
| `PORT` | Port for `next start` (Next.js convention). |
| `NODE_ENV` | Set by Next.js. In non-production the Prisma client is cached on `globalThis` to survive hot reloads. |

## How the AI provider is resolved

Sitare is deliberately **not** bound to one LLM. For every AI request, `resolveProviderConfig()` in `src/lib/ai/config.ts` picks the configuration in this order:

1. **Per-request overrides** — headers sent by the browser from *Settings → AI Provider*:
   `x-sitare-ai-provider`, `x-sitare-ai-model`, `x-sitare-ai-key`, `x-sitare-ai-base-url`.
   If the header provider has no key in the header, the matching env key is used.
2. **Environment** — `AI_PROVIDER` or auto-detection from whichever key exists.
3. **Mock** — deterministic, data-derived output. Also used as a fallback when a real call fails (unless `AI_FALLBACK_TO_MOCK=false`).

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
| `anthropic` | `POST {base}/v1/messages` (`anthropic-version: 2023-06-01`) | System prompt passed as `system`; JSON mode prefills an assistant `{` to encourage strict JSON. |
| `openai` | `POST {base}/chat/completions` | Uses `response_format: {type: "json_object"}` for JSON tasks and `max_completion_tokens`. Works with any OpenAI-compatible server via `OPENAI_BASE_URL`. |
| `gemini` | `POST {base}/models/{model}:generateContent` (`x-goog-api-key`) | Uses `systemInstruction` and `responseMimeType: application/json`. |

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
