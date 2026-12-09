# WhatsApp Marketing Campaigns: implementation plan and progress

Branch: `feature/whatsapp-marketing` (from `main`). Flag: `whatsappMarketing` in `src/lib/features.ts`. Lane D.
Final reference docs (written in step 9): `docs/guides/WHATSAPP_MARKETING.md`.

**Progress: 10 / 10 steps done.** Update this line and the checkboxes as work lands. Every step ends with
`npm run typecheck && npm run lint && npm test` green and one commit.

## 0. Findings from inspecting the repo (what we reuse, what is missing)

| Need | What exists | Decision |
|---|---|---|
| Tenancy | `resolveWorkspaceFromRequest` (membership + role check), every store method takes `workspaceId` | Reuse. Foreign ids behave as "not found". |
| Phone validation, CSV parsing | `retention/phone.ts`, `retention/csv.ts` (`parseCsvRows`) | Reuse `normalizePhone`, `parseCsvRows`. |
| Secret storage | `crypto/secret-box.ts` (AES-256-GCM, `aad` binding, per-purpose key) | Add purpose `whatsapp` (`WHATSAPP_TOKEN_KEY`). One-line shared-core edit. |
| Cron auth | `lib/cron.ts` `rejectUnauthorizedCron`, `vercel.json` crons | Reuse; add one cron entry. |
| Store pattern | interface + memory store + Prisma store, kept out of the main `Repository` | Same pattern, `src/lib/whatsapp/`. |
| Retention (WhatsApp follow-ups, Twilio/mock) | Per-message, owner-initiated, Twilio, global opt-out | **Separate module.** Retention is 1:1 patient follow-ups; this is bulk, consent-gated, Meta Cloud API. No shared tables. |
| Meta Cloud API client, queue, campaigns, templates | none | Build. |
| Job runner | no queue infra, only Vercel cron | DB-backed queue (recipient rows are the queue) drained in bounded batches by a cron route and a "process" route. No new dependency. |

### Missing prerequisites (cannot be created from code)
- A Meta developer app, a verified Business Manager, a WhatsApp Business Account (WABA) and a phone number.
- A permanent System User token (or Embedded Signup, which needs Meta app review / Tech Provider status).
- **Approved** marketing message templates (created in Meta Business Manager; Sitare only syncs and uses them).
- Public HTTPS webhook URL + `META_APP_SECRET` + `META_WEBHOOK_VERIFY_TOKEN`.
- Real-send behaviour is **not provable here**. Everything is tested against stubbed `fetch` and the documented
  Meta payload/signature formats; development uses a `mock` provider that sends nothing.

## 1. Architecture

```
UI (/whatsapp)  →  /api/whatsapp/*  →  src/lib/whatsapp  →  CloudClient (meta | mock)  →  Meta Graph API
Meta  →  /api/whatsapp/webhook (signature verified)  →  status/opt-out events  →  store
Vercel cron / "process" route  →  processDueWork()  →  claim recipients  →  CloudClient.sendTemplate
```

Layout (`src/lib/whatsapp/`): `types`, `phone` re-use, `validate`, `consent` (eligibility), `templates`
(variable extraction, render, resolve), `pricing`, `status` (forward-only ladder), `errors` (transient vs permanent
classification), `cloud/` (`types`, `meta`, `mock`, `index`), `store` + `memory-store` + `prisma-store`,
`audit`, `campaigns` (create, launch, schedule, cancel), `processor` (batch send + retry), `webhook`, `api` (route setup).

### Data model (`prisma/schema/distribution.prisma`, migration `20261019090000_add_whatsapp_marketing`)
`WaAccount` (1 per workspace; `secretEnc` holds the token, `phoneNumberId` unique), `WaContact`
(consent status, timestamp, source; unique `workspaceId+phone`), `WaTemplate` (synced from Meta),
`WaCampaign`, `WaCampaignRecipient` (the queue; unique `campaignId+contactId`, unique `providerMessageId`),
`WaAuditLog`. All carry `workspaceId`; RLS on, no policy (server only), same as retention.

### Key rules
1. **Eligibility** (re-checked at enqueue *and* at send time): contact in this workspace, `consent = opted_in`,
   not opted out, valid phone, deduplicated within the campaign, template `APPROVED`, account `connected`.
2. **Opt-out is absolute and tenant-scoped.** An inbound STOP/UNSUBSCRIBE opts the sender out *only in the workspace that owns the
   receiving phone number id* (Meta payloads carry it). Opted-out contacts are skipped even if already queued.
3. **No plan quotas.** Nothing reads the subscription plan. Cost estimate is informational. Meta's own limits
   (429/throttling, tiers, marketing-per-user limits) are surfaced as errors, not hidden.
4. **Idempotent sends.** The unique `(campaignId, contactId)` row is the idempotency key. A recipient is claimed
   by an atomic `queued → sending` transition; only the claimer calls Meta. Ambiguous outcomes (timeout/network
   error after the request left) are **not retried**; they are recorded `failed` with `outcomeUnknown` because Meta has no
   idempotency key and a retry could message the person twice. Only definite rejections that guarantee no
   send (HTTP 429, throttling codes, 5xx with an error body) are retried with exponential backoff, max 3 attempts.
   Stale `sending` rows (crashed worker) are failed as unknown, never re-sent.
5. **Status only moves forward** (`queued → submitted → sent → delivered → read`; `failed` only before `delivered`).
   "Delivered" is set only by a webhook event. Counters are derived from recipient rows (no fabricated metrics).
6. **Cost.** Estimate = eligible recipients × configured rate (`WHATSAPP_PRICE_PER_MESSAGE`, `WHATSAPP_PRICE_CURRENCY`);
   unset → shown as "pricing not configured". Actual = webhook `pricing.billable` count × the same rate. Meta webhooks report
   billability/category, not amounts, so we say so in the UI.
7. **Secrets** never leave the server: token encrypted with `aad = workspaceId:whatsapp`, never logged, API returns only
   masked metadata. Webhook: GET `hub.verify_token` handshake and POST `X-Hub-Signature-256` HMAC-SHA256 with the app secret,
   constant-time compare, checked before parsing.
8. **Dev/test mode.** `WHATSAPP_MARKETING_PROVIDER=mock` connects a fake account, syncs fake approved templates and "sends"
   nothing. `meta` is the real client. Unset = module shows setup guidance, nothing sends.

## 2. Steps, progress and test cases

Legend: [ ] todo · [~] in progress · [x] done

- [x] **1. Plan + scaffold** (this file, branch, flag `whatsappMarketing`, nav entry + en/hi nav keys).
  Tests: i18n catalogs still match; typecheck.
- [x] **2. Schema + migration** (models above, back-relations on `Workspace`, RLS). Tests: `prisma validate`, `prisma generate`.
- [x] **3. Domain core** (types, validate, consent, templates, pricing, status, error classification).
  Tests: consent matrix (opted_in / unknown / opted_out), phone validation, template variable extraction + render + resolve (missing value,
  literal, contact field), forward-only status, transient-vs-permanent error codes, cost estimate with/without pricing.
- [x] **4. Stores** (interface, memory, Prisma; tenant scoping, claim/atomic transitions, dedupe, audit).
  Tests: tenant isolation (workspace B cannot read/update/delete A's contacts, campaigns, recipients, account), duplicate phone, import upsert never clears opt-out, claim is exclusive.
- [x] **5. Meta Cloud client + mock + credentials** (send template, list templates, validate token, Embedded Signup code exchange, encrypted account storage).
  Tests vs stubbed fetch: request shape (URL, bearer, template components incl. image header), error mapping, token validation, token never in thrown messages/logs, secret round-trip with wrong `aad` fails.
- [x] **6. Campaign engine** (create/update draft, preview, launch now / schedule / cancel, enqueue with eligibility snapshot, processor with retry and recovery, cron + process routes).
  Tests: ineligible contacts excluded and counted with reasons, send-now enqueues without sending, processor sends exactly once under double invocation, transient error retries then succeeds, permanent error fails once, ambiguous error not retried, opt-out after enqueue is skipped, scheduled campaign only runs when due, large campaign processed in bounded batches, mock mode sends nothing real.
- [x] **7. Webhook** (GET verify, POST signature, status updates, pricing capture, inbound STOP → tenant-scoped opt-out, unknown phone number id ignored).
  Tests: bad/missing signature → 403 and no change, good signature updates, out-of-order callbacks harmless, duplicate callback idempotent, STOP only affects owning workspace, "please don't stop" is not an opt-out.
- [x] **8. API routes + UI** (`/whatsapp`: Connection, Contacts (import, consent, opt-out, tags), Campaigns (editor, preview, audience, schedule, estimate), Results (counts, errors, timestamps)).
  Tests: route-level validation helpers, viewer/demo write refusal, UI verified in headless Edge (per memory note) with a temporary harness.
- [x] **9. Docs** (`docs/guides/WHATSAPP_MARKETING.md`, CONFIGURATION.md env vars, API.md routes, TESTING.md, CHANGELOG, MVP_SCOPE note, this plan finalised).
- [x] **10. Full verification** (`npm run check`, `prisma validate`, `next build`), review pass, final honest status.

## 3. Not done / known limits (kept honest, updated at the end)
- Nothing here has sent a real WhatsApp message. Requires valid Meta credentials and an approved template.
- Embedded Signup: server-side code exchange is implemented; the browser launcher (Facebook JS SDK) needs a Meta app config and is not wired, so manual connect (WABA id, phone number id, System User token) is the working path.
- Template *creation/submission* happens in Meta Business Manager; Sitare syncs and uses approved ones.
- Page body strings are English; nav labels are in both catalogs.
- Per-user "marketing messages limit" and tier limits are Meta-enforced and surface as per-recipient errors.

## 4. Progress log
| Date | Step | Note |
|---|---|---|
| 2026-10-19 | 0 | Repo inspected, plan written, branch created from `main`. |
| 2026-10-19 | 2 | Six Wa* models + migration `20261019090000_add_whatsapp_marketing` (RLS on). `prisma validate` OK. `prisma generate` types OK; engine DLL copy blocked by the running dev server (EPERM), harmless. |
| 2026-10-19 | 3 | Pure domain core + CSV import in `src/lib/whatsapp/`; `tests/whatsapp-domain.test.ts` 27 tests pass. Added `paused` campaign status (account-level failures pause instead of failing everyone). |
| 2026-10-19 | 4 | `WaStore` interface + memory + Prisma stores, shared `contact-rules.ts`; `tests/whatsapp-store.test.ts` 20 tests pass (tenant isolation, exclusive claim, CAS, consent-safe import). Prisma store typechecks but has **not been run against a real Postgres** (none available locally). |
| 2026-10-19 | 5 | Meta Cloud client (send/templates/validate/subscribe/signup-code exchange), mock client, encrypted credentials (new `whatsapp` key purpose in `secret-box`), connection service; `tests/whatsapp-cloud.test.ts` 27 tests. Full suite 565/565. All Meta behaviour is against stubbed fetch only. |
| 2026-10-19 | 6 | `campaigns.ts` (draft/preview/launch/schedule/cancel/resume), `processor.ts` (claim, send, retry, recover, pause), cron route `/api/cron/whatsapp` (+ every-minute entry in `vercel.json`, needs Vercel Pro); `tests/whatsapp-campaigns.test.ts` 34 tests (stable over 6 runs after fixing one order-dependent assertion). The "process now" route comes with the other routes in step 8. |
| 2026-10-19 | 7 | `webhook.ts` + public route `/api/whatsapp/webhook` (GET handshake, POST signature-first). Tenant resolved from the receiving phone number id, so STOP opts out in that business only (retention opts out globally; this deliberately does not). `tests/whatsapp-webhook.test.ts` 19 tests incl. the real route handler. Known limit: a status callback that beats our own DB write of the wamid is dropped (not retried by Meta since we answer 200). |
| 2026-10-19 | 8a | API routes under `/api/whatsapp/*` (overview, account, account/signup, templates/sync, contacts, contacts/[id], contacts/import, campaigns, campaigns/[id] + preview/launch/cancel/resume/recipients/simulate, process); contact logic in `contacts.ts` (testable) rather than routes; `tests/whatsapp-contacts.test.ts` 12 tests. Route handlers themselves are thin and only exercised via the webhook route test; session/role checks reuse `resolveWorkspaceFromRequest` (not re-tested here). UI (8b) next. |
| 2026-10-19 | 8b | UI at `/whatsapp` (`src/components/whatsapp/`): Connection (setup guidance, connect, templates, webhook help), Contacts (consent badges, filter, add/edit, import, opt-out), Campaigns (editor with live preview, review/confirm with consent checkbox, schedule, results with error codes and unknown-outcome flag). Verified in headless Edge against the real components with seeded data and mocked API replies: 31/31 scripted checks (rendering, editor preview, review gating, results, contacts filter, connection, no horizontal scroll at 390px, no console errors) plus a real-page check in demo mode (10/10: guidance shown, writes 401, webhook 404). The script lives in the scratchpad, not the repo. Not covered: signed-in flows against the real API (cannot sign in locally). Page strings are English; nav label is in en and hi. |
| 2026-10-19 | 9 | `docs/guides/WHATSAPP_MARKETING.md` (guide, setup, local and real testing, rules, delivery table, verified vs not), CONFIGURATION, API, TESTING, MVP_SCOPE, TEAM, CODEOWNERS, RETENTION pointer, CHANGELOG. |
| 2026-10-19 | 10 | Full suite 630/630 (139 new), `npm run lint` clean, filtered typecheck clean (`npm run check` itself stops on stale `.next/types` from the editor branch, not on code), `prisma validate` OK, `next build` OK with all `/api/whatsapp/*` routes and `/whatsapp`. Not done: anything against live Meta; Postgres store on a real DB; migration drift check (needs a DB). |
| 2026-12-08 | Inbox | Two-way inbox behind flag `whatsappInbox` (off): `WaConversation` + `WaMessage`, migration `20261208090000_add_whatsapp_inbox`; webhook stores customer messages and tracks reply statuses; `inbox.ts` (24-hour window, replies); `/api/whatsapp/inbox/*`; Inbox tab. `tests/whatsapp-inbox.test.ts` 20 tests. UI run signed in (local account, in-memory data, mock provider) in headless Edge. Prisma store for the new tables not run against Postgres. See the guide section "Inbox". |
