# HTTP API reference

All routes live under `/api` and are implemented as Next.js route handlers in `src/app/api`. They are used by the UI but can be called directly.

## Conventions

- **Responses**: success → `{ "data": ..., "meta"?: ... }` with status 200. Errors → `{ "error": "message" }` with 400 (validation), 404 or 500.
- **Validation**: every body is validated with Zod (`src/lib/ai/schemas.ts`, route files). Validation errors list each failing field.
- **Workspace**: the MVP has one workspace (`ws_smilecare`). A different id can be passed as `?workspace=` or the `x-sitare-workspace` header (only meaningful with a database containing that workspace).
- **AI overrides** (optional headers on any `/api/ai/*` call): `x-sitare-ai-provider` (`anthropic|openai|gemini|mock`), `x-sitare-ai-model`, `x-sitare-ai-key` (comma-separated pool allowed), `x-sitare-ai-base-url`.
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
Describe the active configuration (honours override headers): `{ provider, model, source: "request"|"env"|"default", hasKey, keyCount, keyHint, mockFallback, envProviders[] }`. Never returns raw keys.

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

### `GET|PATCH|DELETE /api/assets/[id]`
`GET` returns one asset. `PATCH` body: any of `{ "type", "description", "tags": [] }`; generated assets cannot change type. `DELETE` removes the row and the stored file, and clears the workspace logo if it pointed at this asset. Assets of other workspaces return `404`.

### `GET /api/assets/[id]/file`
The file itself, after the same workspace access check. With Supabase storage this is a `302` to a short-lived signed URL; with local storage the bytes are streamed (`Cache-Control: private`).

---

## Other routes

| Route | Behaviour |
|---|---|
| `GET /demo` | Sets cookie `sitare_mode=demo` (30 days) and redirects 307 to `/dashboard`. |

## Error examples

```json
// 400
{ "error": "Validation failed: idea: Too small: expected string to have >=5 characters; platform: Invalid option: expected one of \"instagram\"|\"facebook\"|\"youtube\"|\"linkedin\"" }
// 404
{ "error": "Post not found" }
```

## Content generation (branded image posts)

| Method | Path | Body / query | Notes |
|---|---|---|---|
| `GET` | `/api/generations?limit=20` | — | Recent generations (stale running jobs are marked failed) |
| `POST` | `/api/generations` | `{ topic, platform?, tone?, notes?, assetIds? }` | `202` with the queued job; the pipeline runs in the background |
| `GET` | `/api/generations/[id]` | — | Poll status, `currentStage`, per-stage records, `outputAssetId` |
| `POST` | `/api/generations/[id]/regenerate` | `{ fromStage, feedback?, notes?, assetIds? }` | New version reusing stages before `fromStage`; `409` while the parent runs |

The finished PNG is served by `GET /api/assets/[outputAssetId]/file`. AI provider headers
(`x-sitare-ai-*`) are honoured as for the other AI routes.

## Live trends

See [TREND_PIPELINE.md](TREND_PIPELINE.md).

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/trends/scan` | — | Latest `TrendScan` (`running` / `ready` / `failed`) or `null`; `content` holds source reports, ranked trends and business matches |
| `POST` | `/api/trends/scan` | `{ force? }` | `202` and a new or running scan; a ready scan younger than 15 min is returned (`200`) unless `force` |
| `POST` | `/api/trends/generate` | `{ scanId, trendId, platform?, notes? }` | `202` with a generation built from the stored match (`409` if the scan is no longer the latest); poll `/api/generations/[id]` |

`POST /api/generations` also accepts an optional `trend` object (title, angle, hook, localConnection, format, formatNotes, visualIdea, hashtags, sources, url).

## Business co-worker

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

Write endpoints accept signed-in members (not viewers); demo visitors may use them while the in-memory dataset is active.

## Plans

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/plan` | — | `{ plan, segment, plans }` |
| `PUT` | `/api/plan` | `{ plan: "starter"\|"growth"\|"pro" }` | Owner (or demo). No payment integration yet |

Routes for plan-gated features return **402** with an upgrade message when the plan lacks the feature (see `src/lib/plans.ts`).

## Stock & margins (feature `stock`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/stock` | — | `{ analyses: [{ product, quotes, best, verdict, reason, monthlyProfit, switchSaving, reorder, expiry }], summary }` |
| `POST` | `/api/stock` | `{ name, mrp, sellingPrice, category?, unit?, stock?, reorderLevel?, monthlySales?, expiryDate? }` | Create item |
| `PATCH` | `/api/stock/[id]` | any item field | |
| `POST` | `/api/stock/[id]` | `{ id?, supplier, costPrice, schemeBuy?, schemeFree?, discountPct?, creditDays?, minOrderQty?, phone?, notes? }` | Add (or update with `id`) a supplier quote |
| `DELETE` | `/api/stock/[id]` | — | Delete item; `?quote=<id>` deletes one quote |

## Appointments (feature `appointments`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/api/appointments?from&to` | — | `{ appointments (with customer name/phone), stats, followUps }` |
| `POST` | `/api/appointments` | `{ customerId, startsAt, service?, durationMin?, status?, followUpOn?, notes? }` | |
| `PATCH` | `/api/appointments/[id]` | any field | e.g. `{ status: "no-show" }` |
| `POST` | `/api/appointments/[id]` | — | Marks reminded; returns `{ text, whatsapp }` link. Needs consent + phone |
| `DELETE` | `/api/appointments/[id]` | — | |
