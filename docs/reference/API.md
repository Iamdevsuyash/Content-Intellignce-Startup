# HTTP API reference

All routes live under `/api` and are implemented as Next.js route handlers in `src/app/api`. They are used by the UI but can be called directly.

## Conventions

- **Responses**: success → `{ "data": ..., "meta"?: ... }` with status 200. Errors → `{ "error": "message" }` with 400 (validation), 404 or 500.
- **Validation**: every body is validated with Zod (`src/lib/ai/schemas.ts`, route files). Validation errors list each failing field.
- **Workspace**: the MVP has one workspace (`ws_smilecare`). A different id can be passed as `?workspace=` or the `x-sitare-workspace` header (only meaningful with a database containing that workspace).
- **AI overrides** (optional headers on any `/api/ai/*` call and on `POST /api/generations`): `x-sitare-ai-provider` (`anthropic|openai|gemini|mock`), `x-sitare-ai-model`, `x-sitare-ai-key` (comma-separated pool allowed), `x-sitare-ai-base-url`. For demo and development: once the workspace has its own stored key for the provider in use (see `/api/ai/secrets`), the key and base URL headers are ignored (unless `NODE_ENV=development` or `AI_ALLOW_BROWSER_KEYS=true`). Precedence: headers > workspace key > environment. A stored key that cannot be decrypted gives `503` with a message.
- **AI meta**: `meta = { provider, model, mock, latencyMs, fallbackReason? }`.
- All routes are dynamic (never cached).

Examples below use `curl` against `http://localhost:3000`.

---

## AI routes

### `GET|POST /api/ai/analyze`
Account-wide analysis: summary, insights, recommended actions, content score, strengths, weaknesses.

```bash
curl http://localhost:3000/api/ai/analyze
```
```json
{ "data": {
    "summary": "SmileCare Dental Clinic is growing steadily…",
    "insights": [{ "id": "ins_edu_vs_promo", "title": "Educational content performs 142% better than promotional content", "body": "…", "impact": "high", "metric": "Avg reach", "delta": 142, "category": "performance" }],
    "actions": [{ "id": "act_reels", "title": "Publish 3 educational reels this week", "description": "…", "effort": "medium", "expectedLift": "+25–40% reach", "href": "/generator" }],
    "contentScore": 71, "strengths": ["…"], "weaknesses": ["…"] },
  "meta": { "provider": "mock", "model": "sitare-mock-v1", "mock": true, "latencyMs": 3 } }
```

### `POST /api/ai/analyze-post`
Explain one post. Body: `{ "postId": "post_001" }`. Returns `{ verdict, whyItWorked[], whatToImprove[], repurposeIdeas[], score }`. 404 if the post does not exist.

### `POST /api/ai/trends`
Content ideas for trends. Body: `{ "trendIds"?: ["trend_01"] }` (omit for the top five by opportunity).
Returns `{ headline, recommendations: [{ trendId, ideas: [{ title, hook, format, whyNow }] }] }`.

### `POST /api/ai/generate`
Full content pack.
```json
{ "industry": "healthcare-dental", "platform": "instagram", "contentType": "reel",
  "audience": "Parents in Varanasi", "tone": "friendly",
  "topic": "why gums bleed while brushing", "brandName": "SmileCare", "location": "Varanasi" }
```
Enums: `platform` ∈ instagram|facebook|youtube|linkedin; `contentType` ∈ reel|carousel|image|story|video|text; `tone` ∈ professional|friendly|educational|witty|inspiring|urgent.
Returns `{ hook, idea, script, scenes: [{ scene, duration, visual, audio }], caption, hashtags[], cta, predictedScore, alternativeHooks[] }`.

### `POST /api/ai/predict`
Explainable prediction.
```json
{ "idea": "Why do gums bleed while brushing? Dentist explains", "hook": "If your gums bleed, watch this.",
  "platform": "instagram", "format": "reel", "category": "educational", "postingHour": 19, "postingDay": 3 }
```
`category` (optional) ∈ educational|promotional|behind-the-scenes|testimonial|myth-busting|before-after|faq|trend|community. `postingHour` 0–23, `postingDay` 0 (Sun)–6.
Returns:
```json
{ "data": {
    "score": { "score": 67, "grade": "B",
      "factors": [{ "key": "hook", "label": "Hook Strength", "score": 82, "weight": 0.22, "contribution": 18.04, "explanation": "…", "suggestion": "…" }],
      "matchedTrends": [{ "id": "trend_01", "name": "…", "similarity": 40 }],
      "expectedReach": { "low": 10000, "mid": 16000, "high": 25000 },
      "expectedEngagementRate": 6.6, "viralityProbability": 32, "improvements": ["…"] },
    "narrative": { "summary": "…", "improvedHook": "…", "improvements": ["…"], "risks": ["…"] } },
  "meta": { … } }
```
The `score` object is always computed by the heuristic (`src/lib/scoring/performance-score.ts`); only `narrative` comes from the LLM/mock.

### `GET|POST /api/ai/competitors`
Content gap analysis: `{ summary, yourPosition, gaps: [{ topic, description, opportunity, competitorsDoingIt[], suggestedContent }], threats[], advantages[], recommendations[] }`.

### `POST /api/ai/strategy`
30-day plan. Body: `{ "startDate": "2026-09-04", "days": 30, "postsPerWeek": 5, "goals"?: ["Grow followers"], "platforms"?: ["instagram"] }` (`days` 7–31, `postsPerWeek` 2–14).
Returns `{ theme, pillars: [{ name, share, why }], weeklyCadence, items: [{ date, time, title, platform, format, category, hook, notes?, predictedScore, source }] }`.

### `POST /api/ai/optimize`
Rewrite content. Body: `{ "content": "…", "platform": "instagram", "goal": "engagement" }` (`goal` ∈ reach|engagement|saves|conversions).
Returns `{ optimized, changes: [{ what, why }], hookOptions[], hashtags[], scoreBefore, scoreAfter }`.

### `POST /api/ai/chat`
Strategist chat. Body: `{ "messages": [{ "role": "user", "content": "What should I post this week?" }] }` (1–30 messages, roles user|assistant). Returns `data` as a Markdown string.

### `GET /api/ai/config`
Describe the active configuration for the caller's workspace (honours override headers and the workspace key): `{ provider, model, source: "request"|"workspace"|"env"|"default", hasKey, keyCount, keyHint, mockFallback, envProviders[], secretError }`. Never returns raw keys; for a workspace key `keyHint` is `…` plus the last 4 characters. `secretError` is a message when the stored key cannot be read, else `null`.

### `GET /api/ai/secrets`
Which providers have a workspace key: `{ secrets: [{ provider, last4, updatedAt }], canStore, canManage, browserKeysAllowed }`. Never returns a key or its ciphertext. `canStore` is false when the server has no `AI_SECRETS_KEY`; `canManage` is true for Owners.

### `PUT /api/ai/secrets`
Owners only (`403` for members and viewers, `401` in demo mode). Body `{ "provider": "anthropic"|"openai"|"gemini", "apiKey": "…" }` (a comma-separated list is kept as a rotation pool, up to 10 keys). Stores the key encrypted, replacing any earlier key for that provider, and returns `{ provider, last4, updatedAt }` only. `503` when `AI_SECRETS_KEY` is not set (nothing is stored), `400` for a key that does not look valid.

### `DELETE /api/ai/secrets?provider=openai`
Owners only. Removes the workspace's key for that provider: `{ cleared: true }`.

### `POST /api/ai/config`
Connection test with the effective configuration: `{ okay: true, provider, model, latencyMs, reply }` or `{ okay: false, error, latencyMs }`. Always 200.

---

## Data routes

### `GET /api/calendar`
All calendar items for the workspace.

### `POST /api/calendar`
Upsert one item or an array (max 100). Item shape:
```json
{ "id": "cal_123", "title": "Smile of the Week", "date": "2026-09-10", "time": "19:00",
  "platform": "instagram", "format": "reel", "category": "before-after",
  "status": "idea", "notes": "…", "predictedScore": 78, "source": "manual" }
```
`status` ∈ idea|draft|ready|scheduled|published; `source` ∈ manual|ai|trend. Returns the upserted items.

### `DELETE /api/calendar`
Body `{ "id": "cal_123" }`.

### `GET /api/competitors`
All competitors.

### `POST /api/competitors`
Add one. Body `{ "name": "Dentzz", "handle": "dentzz.varanasi", "platform": "instagram", "location"?: "Sigra", "followers"?: 31200 }`. In the MVP a deterministic profile (history, mix, recent posts) is synthesised from the handle. Returns the created competitor.

### `DELETE /api/competitors`
Body `{ "id": "comp_1" }`.

### `GET /api/assets`
All assets of the workspace, newest first. Optional `?type=logo|photo|product|team|video|marketing|generated`.

### `POST /api/assets`
`multipart/form-data` upload (members and owners). Fields: `file` (PNG, JPEG or WebP, ≤ 8 MB, 32–8000 px per side, ≤ 40 MP), `type` (`logo|photo|product|team|marketing`), optional `description` (≤ 500 chars) and `tags` (comma-separated, ≤ 20). The format and dimensions are read from the file bytes, not from the client's content type. Returns `201` with the created asset; invalid files return `422`.

### Video clips: `POST /api/assets/video/target`, `PUT /api/assets/video/local`, `POST /api/assets/video/complete`
Videos (MP4, MOV, WebM; up to 100 MB and 1–60 s) are too big for a request to this app, so they upload straight to storage in two steps. `POST /api/assets/video/target` with `{contentType, bytes}` returns `{target, path, maxBytes}`: `target` is a Supabase signed upload (`{kind: "supabase", bucket, path, token}`, used with `uploadToSignedUrl`) or, with local storage in development, `{kind: "local", path}` (then `PUT /api/assets/video/local?path=…` with the raw bytes and the video `Content-Type`). After the upload, `POST /api/assets/video/complete` with `{path, contentType, description?, tags?, client?}` checks the object, reads its size and length (ffprobe when installed, else `client: {durationSec, width, height, posterBase64?}` measured by the browser), saves a poster frame and returns the `video` asset (201). A rejected upload is deleted. Errors: 413/422 with a message (too long, too short, unreadable, wrong workspace).

### Video editor (flag `videoEditor`; returns 404 when off): `POST /api/editor/render`
Body: an `EditPlan` (`src/lib/editor/types.ts`, see docs/plans/VIDEO_EDITOR.md): sources (uploaded videos up to 60 s and photos), kept parts with an optional transition per join, lighting `look`, overlays and context. Needs write access and ffmpeg on the server (503 otherwise). Renders synchronously (`maxDuration` 300) and returns `201 { data: { asset, durationSec, skippedOverlays } }`, where `asset` is the new `generated` MP4. Errors: 400 for an invalid plan, 404 for a file that is not in the workspace, 422 for a file of the wrong kind or shorter than the plan says.

### Video editor memes (flag `videoEditor`; returns 404 when off): `POST /api/editor/meme`
Body: `{ action: "preview" | "frame" | "caption" | "post", templateId, fields, images?, background?, size?, caption?, thumb? }`: `templateId` is a card from `src/lib/editor/meme-templates.ts`, `fields` at most 4 blanks of 60 characters, `images` at most 2 asset ids of the workspace, `background` `"gradient"` (default) or `"solid"` when there is no picture, `size` `"square"` (1080×1080), `"portrait"` (1080×1350, default) or `"story"` (1080×1920). `preview` is read-only (works in demo mode) and returns the image with `cache-control: no-store`; with `thumb: true` it returns a 270 px-wide copy, for the editor's card-style picker. `frame` is read-only too and returns the card as it sits in the video (a transparent 1080×1920 PNG, the same picture `POST /api/editor/render` lays over the footage; `size` and `background` are ignored), for the editor's live preview. `caption` needs write access (it spends the workspace's AI quota) and returns `200 { data: { caption, warnings } }`: the caption and a hashtag line, written by the generator's script stage (`runScriptStage`, so the deterministic mock offline) and checked with its language and advertising-rule checks (one retry with the findings as feedback); `warnings` are what the checks still found, shown to the owner and never blocking. `post` needs write access, takes the caption the owner kept or edited (`caption`, at most 2200 characters, optional) and returns `201 { data: { asset, caption, sources } }`, where `asset` is a new `generated` image (PNG, or JPEG over a photo) whose description holds the typed words and the caption (the description is cut at 500 characters; `caption` in the response is complete) and `sources` marks each picture `uploaded` or `library`. Errors: 400 invalid body, 422 a required blank is empty or a picture is not an image, 404 a picture that is not in the workspace, 403 a read-only member for `caption` and `post`.

A meme in the video is not a call to this route: it is an overlay of kind `meme` in the `EditPlan` posted to `/api/editor/render` (`templateId` from the meme library, `fields`, `images`, placed on the output timeline; at most 2 per video, none overlapping the hook, the closing card or each other). The render draws it as the card on a transparent video frame, with the same drawing code as the post.

### Famous Indian meme suggestions (flag `videoEditor`; returns 404 when off): `GET /api/editor/memes`
Query: `description`, `tags` (comma-separated) and `item` (what the caption is about, at most 20 characters), all optional. Read-only, so it works in demo mode. Returns `{ data: { recommendations: [{formatId, name, origin, captions, score, reasons, sightings}], trending: [{title, url, source, rank}], live, fetchedAt } }`: up to eight famous Indian meme formats ranked for the workspace's industry, with captions (at most 60 characters) in its language and the hot posts that lifted them. `live: false` means the weekly signal from Indian meme communities could not be read and the list is ranked by business fit alone. A caption is added to the video as an ordinary `meme` overlay on the `caption-bar` card. See docs/plans/VIDEO_EDITOR.md, Famous Indian memes.

### Publishing (flag `publishing`; returns 404 when off)
`POST /api/publish` `{generationId, platform, scheduledFor?}` (members and owners): publishes a finished post or video. Returns **202** with the queued publication; poll `GET /api/publish?generationId=…` (publications newest first, with `meta.publishing` = `{enabled, provider}`). `scheduledFor` is an ISO time 5 minutes to a year ahead. Errors: `409` (not finished, or already queued, scheduled or published on that platform), `422` (platform not the business's, bad time), `503` (publishing not set up). The same post is never published twice to a platform; a failed one can be published again.
`GET|PUT|DELETE /api/social/connection`: the workspace's provider connection. `PUT {profileKey, label?}` (owner only) stores the provider profile key encrypted (`400` when the server uses a direct provider: those connect through OAuth); `GET` returns the connection without any secret, plus `oauth: {available, connected}` (the platforms this server can connect and the ones this business has; empty unless `PUBLISH_PROVIDER` is `meta`, `youtube` or `direct`). `DELETE` removes the connection; with a direct provider `DELETE ?platform=instagram|youtube` forgets just that platform.
`GET /api/social/oauth/[platform]/authorize` (`platform` = `instagram` or `youtube`; owner only): returns `{url}`, the platform's consent-screen URL, carrying a signed `state` valid 10 minutes and bound to the workspace and the signed-in user. `503` when that platform's app is not configured.
`GET /api/social/oauth/[platform]/callback`: the redirect URI registered with the platform. Checks the `state`, exchanges the `code`, stores the tokens encrypted and redirects to `/settings?social=connected` (or `?social=error&reason=...`). Never returns JSON. Direct providers have never been run against live accounts; see CONFIGURATION.md.

### `GET|PATCH|DELETE /api/assets/[id]`
`GET` returns one asset. `PATCH` body: any of `{ "type", "description", "tags": [] }`; generated assets cannot change type. `DELETE` removes the row and the stored file, and clears the workspace logo if it pointed at this asset. Assets of other workspaces return `404`.

### `GET /api/assets/[id]/file`
(`?poster=1` returns a video's still frame as a JPEG.)
The file itself, after the same workspace access check. With Supabase storage this is a `302` to a short-lived signed URL; with local storage the bytes are streamed (`Cache-Control: private`). Single byte ranges (`Range: bytes=a-b`, `a-`, `-n`) return `206` with `Content-Range` (browsers need them to seek in videos); an unsatisfiable range returns `416`.

### `GET /api/generations`
Generation history of the workspace (branded image posts and short videos), newest first. Optional `?limit=` (1–50, default 20). Jobs that stopped updating for 10 minutes are returned (and stored) as `failed`.

### `POST /api/generations`
Start a branded 1080×1350 image post or a 15–30 s 1080×1920 video (members and owners; `401` in demo mode, `403` for viewers). Body `{ "format"?: "image_post" | "video", "topic": "Why gums bleed while brushing", "platform"?: "instagram", "tone"?: "friendly", "notes"?: "20% off cleanings this week", "assetIds"?: ["ast_…"], "trendId"?: "trd_…", "heroClip"?: true }` (`format` defaults to `image_post`; `topic` 3–300 chars, `notes` ≤ 500, at most 5 assets, all from this workspace). `trendId` is the Content Ideas trend the post came from: its name, angle and hashtags are read from this workspace's unexpired trend and stored as `input.trend`; an unknown or expired id is ignored. `heroClip` (videos only, `400` otherwise) animates the opening scene with an AI clip, about $0.50 each; it returns `503` when the server has no `VIDEO_CLIP_PROVIDER`. Returns `202` with the queued `ContentGeneration`; the pipeline runs after the response. The `x-sitare-ai-*` headers apply to the LLM stages. At most 3 jobs may be queued or running per workspace (`429` otherwise). `format: "video"` returns `503` when the server has no video renderer (see `VIDEO_RENDERER` in CONFIGURATION.md).

```bash
curl -X POST http://localhost:3000/api/generations -H 'content-type: application/json' \
  -d '{"topic":"Why gums bleed while brushing"}'
```

### `GET /api/generations/[id]`
Status for polling (`Cache-Control: no-store`): `status` (queued · running · completed · failed), `currentStage`, per-stage records in `stages` (status, output, provider, model, costUsd, latencyMs, attempts, error), `costUsd`, `error`. When completed, `outputAssetId` is the post (JPEG) or video (MP4); fetch it with `GET /api/assets/[id]/file`. For a video, `stages.composition.output.video` has the duration, renderer and each scene's start, length and measurements, plus `voiceover` (provider, model, voice and each spoken line with its start and length, or null), `voiceoverError` when an expected voice failed, and `captions` (WebVTT text, or null). `stages.quality_check.output` is the QC report (`passed`, `checks[]`, `retryStage`, `feedback`).

### `POST /api/generations/[id]/regenerate`
Create the next version (`parentId` = `id`, `version` + 1); the source version is never changed. Body (all optional):

| Field | Effect |
|---|---|
| `fromStage` | Stage to restart from (default `script`); earlier finished stages are copied. A stage that never finished in the source moves the restart earlier. |
| `feedback` | Instructions for the stage the new version restarts from (≤ 500 chars). |
| `edits` | `{ headline?, supportingLine?, cta?, caption?, hashtags?, beats? }` — re-typesets the existing layout and pictures (restarts at `composition`, no new image). `beats` are a video's scene lines; their number must stay the same (`409` otherwise). In a narrated video an edited line is also what the narrator says for that scene (a new CTA for the card). |
| `differentPhoto` | Exclude the photo the source used; asset selection picks another or generates a background. |

Returns `202` with the new version. `409` while the source is still running or when edits are invalid; `404` for an unknown id; `429` at the active-job limit.

---

### Retention (flag `retention`; returns 404 when off)
All routes are scoped to the workspace; writes need a signed-in member or owner (the demo workspace is read-only).
- `GET /api/retention/contacts` · `POST /api/retention/contacts` `{name, phone, language?, treatment?, lastVisitOn?, followUpOn?, appointmentAt?, recallAfterDays?, consent?, notes?}` → 201; `409` when the number already exists, `400` for an invalid number or date.
- `PATCH /api/retention/contacts/{id}`: only the fields sent change; `null` clears a date; `optedOut: true|false` sets or clears the opt-out. `DELETE` removes the contact and its history.
- `POST /api/retention/import` `{csv, dryRun?}`: parses a patient list. `dryRun` validates only. Returns `{ready, created, updated, errors:[{line, message}]}`; bad rows are skipped, new numbers added, known numbers updated, opt-outs kept. At most 2,000 rows.
- `GET /api/retention/due`: today's list, each `{contact, kind, overdueDays, reason, message, whatsappUrl}`.
- `POST /api/retention/outreach` `{contactId, kind, language, message}`: records that a message was opened in WhatsApp (the person leaves the list for the kind's cooldown). `409` when the contact has opted out.
- `POST /api/retention/send` `{contactId, kind, language, message}`: sends through the configured WhatsApp Business API provider (opt-in; `503` when `WHATSAPP_PROVIDER` is not set up). Needs a signed-in member or owner. Returns `201 {outreach, usedTemplate}`; `usedTemplate` means an approved template's wording was sent instead of `message`. Every attempt is recorded in `RetentionOutreach` (channel `whatsapp-api`), including the ones it refuses: `409` opted out or still in the cooldown for that kind, `422` consent not recorded or the text fails the workspace's compliance check (a blocked attempt is logged with status `blocked` and does not start a cooldown), `502` the provider rejected or could not send it (logged `failed` with the reason), `404` unknown contact.
- `POST /api/retention/webhook`: called by the WhatsApp provider, not the browser; no session. The provider's signature (Twilio: `X-Twilio-Signature`, HMAC-SHA1 over the URL in `WHATSAPP_WEBHOOK_URL` plus the sorted form parameters) is verified before anything is read; a call that fails verification gets `403` and changes nothing. Delivery states (queued, sent, delivered, read, failed) update the row with that provider message id, moving only forward; an inbound STOP, UNSUBSCRIBE, CANCEL and similar (also Hindi) opts the sender's phone number out in every workspace. Answers `200` with an empty `<Response/>`; `404` when the flag or provider is off, `500` on a store error so the provider retries.

## Service area

Where a business's customers are, for local trends in Content Ideas (`src/lib/trends/location`). Onboarding's contact step seeds an unconfirmed area from the PIN code and city; Settings confirms it.

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/location/pincode?pin=411038` | — | PIN → state, district, city, coordinates, nearby localities, default customer languages. Needs a signed-in user (or demo), not a workspace, so onboarding can use it. `400` bad PIN, `404` unknown |
| `GET` | `/api/workspace/location` | — | `{ location, confirmed }`: the stored service area, or an unconfirmed draft from `Workspace.location` |
| `PUT` | `/api/workspace/location` | `{ pincode?, stateCode?, city?, district?, locality?, languages?, serviceRadiusKm?, lat?, lng? }` | Saves and confirms the service area and keeps `Workspace.location` in step. `400` without a PIN or a city and state |

## Business co-worker (flag `coworker`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/coworker/brief` | — | Latest brief; builds one if none exists (or a build died) |
| `POST` | `/api/coworker/brief` | — | Rebuild in the background (`202`) |
| `POST` | `/api/coworker/chat` | `{ messages: [{role, content}], web? }` | `{ reply, sources }` |

## Customers and the customer assistant

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/customers` | — | List with `portalUrl`, `unread`, `lastMessageAt` |
| `POST` | `/api/customers` | `{ name, phone?, email?, notes?, tags?, consent: true, consentNote? }` | Consent is required |
| `GET` | `/api/customers/[id]` | — | `{ customer, messages }`; marks the customer's messages read |
| `PATCH` | `/api/customers/[id]` | any of the create fields; `consent: false` withdraws | |
| `DELETE` | `/api/customers/[id]` | — | Erases the customer and their messages |
| `POST` | `/api/customers/[id]/messages` | `{ kind: "tip"\|"reminder"\|"note", title, body }` or `{ kind: "prescription", prescription: { doctorName, registrationNumber, diagnosis?, items[], advice?, followUp? } }` | `403` without consent; prescriptions only for healthcare. Returns WhatsApp/SMS/email share links |
| `POST` | `/api/customers/[id]/rotate-link` | — | New portal token |
| `POST` | `/api/customers/tips` | `{ topic, customerId?, kind? }` | AI draft only; nothing is sent |
| `POST` | `/api/customers/broadcast` | `{ kind, title, body, customerIds?, tag? }` | `{ sent, skippedNoConsent }` |
| `GET`/`PUT` | `/api/assistant/settings` | `{ enabled?, name?, greeting?, instructions? }` | |
| `GET` | `/api/portal/[token]` | — | Public, token-authenticated portal view (no private notes) |
| `POST` | `/api/portal/[token]` | `{ message }` | Assistant reply; 10 messages/min per link; emergencies get a fixed 112/108 reply |

Write endpoints accept signed-in members (not viewers); demo visitors may use them while the in-memory dataset is active. These customers are separate from the retention contacts above (`/api/retention`, flag `retention`).

## Plans

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/plan` | — | `{ plan, segment, plans }` |
| `PUT` | `/api/plan` | `{ plan: "starter"\|"growth"\|"pro" }` | Owner (or demo). With flag `billing` on, demo only (403 otherwise): plans change through approved payments |

Plan payments (`/api/billing/*`, `/api/cron/billing`, flag `billing`) are listed in [BILLING.md](../guides/BILLING.md#routes).

Routes for plan-gated features return **402** with an upgrade message when the plan lacks the feature (see `src/lib/plans.ts`). Plans are separate from the product module flags in `src/lib/features.ts`.

## Stock & margins (plan feature `stock`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/stock` | — | `{ analyses: [{ product, quotes, best, verdict, reason, monthlyProfit, switchSaving, reorder, expiry }], summary }` |
| `POST` | `/api/stock` | `{ name, mrp, sellingPrice, category?, unit?, stock?, reorderLevel?, monthlySales?, expiryDate? }` | Create item |
| `PATCH` | `/api/stock/[id]` | any item field | |
| `POST` | `/api/stock/[id]` | `{ id?, supplier, costPrice, schemeBuy?, schemeFree?, discountPct?, creditDays?, minOrderQty?, phone?, notes? }` | Add (or update with `id`) a supplier quote |
| `DELETE` | `/api/stock/[id]` | — | Delete item; `?quote=<id>` deletes one quote |

## Appointments (plan feature `appointments`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/appointments?from&to` | — | `{ appointments (with customer name/phone), stats, followUps }` |
| `POST` | `/api/appointments` | `{ customerId, startsAt, service?, durationMin?, status?, followUpOn?, notes? }` | |
| `PATCH` | `/api/appointments/[id]` | any field | e.g. `{ status: "no-show" }` |
| `POST` | `/api/appointments/[id]` | — | Marks reminded; returns `{ text, whatsapp }` link. Needs consent + phone |
| `DELETE` | `/api/appointments/[id]` | — | |

### WhatsApp campaigns (flag `whatsappMarketing`; returns 404 when off)

All routes are scoped to the signed-in workspace; reads work in demo mode, writes need a member or owner (`401` demo, `403` viewer). Another workspace's ids answer `404`.
Responses are `{data}` or `{error}` like the rest of the API. Tokens are never returned.

- `GET /api/whatsapp/overview`: setup state (`provider`, `webhookReady`, `tokenKeyConfigured`), pricing, account, templates, contacts, campaigns with `stats` and `actualCost`.
- `POST /api/whatsapp/account` `{wabaId, phoneNumberId, accessToken}` → `201 {account, templates, warnings}`. Meta confirms the token first (`422` rejected, `502` unreachable, `409` number already connected elsewhere, `503` not configured or no `WHATSAPP_TOKEN_KEY`). `DELETE` disconnects and deletes the token.
- `POST /api/whatsapp/account/signup` `{code, wabaId, phoneNumberId}`: finishes Embedded Signup server-side (needs `META_APP_ID` and `META_APP_SECRET`).
- `POST /api/whatsapp/templates/sync`: reloads templates and approval status from Meta. An expired token marks the account `invalid`.
- `GET|POST /api/whatsapp/contacts` `{name, phone, source?, tags?, metadata?, consentStatus?, consentSource?, consentAt?}`: consent defaults to `unknown`; `opted_in` needs `consentSource`. `409` duplicate number, `400` invalid.
- `PATCH|DELETE /api/whatsapp/contacts/{id}`: only fields sent change; changing `consentStatus` is audited (`opted_out` stops all messages; `opted_in` needs a source and lifts an opt-out).
- `POST /api/whatsapp/contacts/import` `{csv, dryRun?}` → `{ready, optedIn, duplicatesInFile, created, updated, keptOptedOut, errors:[{line, message}]}`. Consent only from the file's consent column; opt-outs are never cleared; at most 5,000 rows.
- `GET|POST /api/whatsapp/campaigns` (list / create a draft `{title, templateId, variables, mediaUrl?, audience?}`). Nothing is sent by creating a draft.
- `GET|PATCH|DELETE /api/whatsapp/campaigns/{id}`: detail with `stats`, `estimatedCost`, `actualCost`; edit or delete **drafts** only (`409` otherwise).
- `GET /api/whatsapp/campaigns/{id}/preview`: rendered message, `recipientCount`, `skipped` reasons, `estimatedCost`, and `blockers` (why it cannot be launched). Sends nothing.
- `POST /api/whatsapp/campaigns/{id}/launch` `{mode:"now"}` or `{mode:"schedule", at}`: queues recipients and returns at once (`409` if not a draft or already launched, `422` if blocked, `503` provider off). Messages are sent by the worker, not this request.
- `POST /api/whatsapp/campaigns/{id}/cancel` and `POST …/resume`: cancel skips unsent recipients; resume continues a paused campaign.
- `GET /api/whatsapp/campaigns/{id}/recipients?status=&limit=&offset=`: per-recipient status, Meta error code and reason, `outcomeUnknown`, timestamps (the raw provider response is not returned).
- `POST /api/whatsapp/process`: sends this workspace's next batch (at most 25). Safe alongside the cron. `POST …/campaigns/{id}/simulate` `{status: "delivered"|"read"}` exists only with `WHATSAPP_MARKETING_PROVIDER=mock`.
- `GET|POST /api/whatsapp/webhook`: called by Meta, no session. `GET` answers the subscribe handshake when `hub.verify_token` matches. `POST` verifies `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with `META_APP_SECRET`) before reading anything: `403` and no change on failure; statuses move forward only, pricing is recorded, a whole-message STOP opts the sender out in the workspace owning the receiving number; `404` when off, `400` for non-JSON, `500` on a store error so Meta retries.
- `GET /api/cron/whatsapp`: the worker (requires `Authorization: Bearer $CRON_SECRET`).

Inbox (flag `whatsappInbox`; `404` when off):

- `GET /api/whatsapp/inbox`: conversations, newest first (at most 100), each with `contactName` (a saved contact with the same number, or `null`), `unreadCount` and `window: {open, closesAt}`.
- `GET /api/whatsapp/inbox/{id}`: `{conversation, messages, contact, window}`, the latest 200 messages oldest first.
- `POST /api/whatsapp/inbox/{id}/read`: sets the unread count to zero.
- `POST /api/whatsapp/inbox/{id}/messages` `{text}` → `201` with the stored message. `409` when more than 24 hours have passed since the customer last wrote, or no account is connected; `400` empty or over 4,096 characters; `503` provider off. A message Meta refuses is still `201`, with `status: "failed"` and `error`.
- `POST /api/whatsapp/inbox/simulate` `{phone, text, name?}`: a pretend customer message, only with `WHATSAPP_MARKETING_PROVIDER=mock`.
- With the flag on, the webhook also stores customer messages (each Meta message id once) and applies delivery statuses to replies.

## Other routes

| Route | Behaviour |
|---|---|
| `GET /demo` | Sets cookie `sitare_mode=demo` (30 days) and redirects 307 to the app home (`HOME_PATH`: `/generator` on `main`, `/dashboard` with `feature/dashboard`). |

## Error examples

```json
// 400
{ "error": "Validation failed: idea: Too small: expected string to have >=5 characters; platform: Invalid option: expected one of \"instagram\"|\"facebook\"|\"youtube\"|\"linkedin\"" }
// 404
{ "error": "Post not found" }
```

## Partner usage report (admin only; `USAGE_ADMIN_EMAILS`)

### `GET /api/usage/export`
CSV of per-workspace usage, one row per business (same columns as the `/usage` page). Query: `asof=YYYY-MM-DD`, `anon=1`, `noemail=1`, `all=1`.
Returns `404` unless the signed-in user's email is in `USAGE_ADMIN_EMAILS`, and `503` when no database is configured. Read-only.
