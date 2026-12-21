# WhatsApp Marketing Campaigns (flag `whatsappMarketing`)

Bulk, consent-gated WhatsApp messages from a business to its own customers (offers, announcements, updates), sent
through Meta's official **WhatsApp Business Platform Cloud API** with templates Meta has approved. Lane D.
The build plan and progress log is [WHATSAPP_MARKETING.md](../plans/WHATSAPP_MARKETING.md).

It is separate from [Retention](RETENTION.md) (one-to-one patient follow-ups through Twilio): its own tables, store,
routes, page and tests. They share only the workspace, sign-in, the phone and CSV helpers and the UI shell.

> **Status: never run against a live Meta account.** Everything is tested against stubbed `fetch` and against the
> formats Meta documents. Before relying on it, connect a real WhatsApp Business Account (Meta provides a test number),
> send to a verified test recipient, and watch a real delivery callback arrive. See "What is and is not verified".

## What you can do

- **Connection**: connect a WhatsApp Business Account (account id, phone number id, System User token). Meta is asked to
  confirm the token works on that number before anything is stored.
- **Templates**: sync the account's templates and their approval status. Only `APPROVED` templates can be sent.
  Templates are written and approved in WhatsApp Manager; Sitare reads and uses them.
- **Contacts**: name, number, source, tags, custom details, **consent status with timestamp and source**, opt-out,
  CSV import with validation and duplicate detection, search and filter.
- **Campaigns**: title, approved template, variable mapping (first name, full name, phone, a custom detail, fixed text,
  with fallbacks), header image/video link, audience (all opted-in contacts, or contacts with chosen tags), live
  preview, drafts, review with recipient count and cost estimate, **send now or schedule**, cancel, resume.
- **Results**: selected, submitted, delivered, read, failed and skipped counts, per-recipient status with Meta's error
  code and reason, timestamps, estimated and actual charges.

## What you need on Meta's side (Sitare cannot create these)

1. A Meta developer app and a verified Meta Business account.
2. A WhatsApp Business Account (WABA) with a phone number added. Meta also offers a free test number for development.
3. A **System User access token** with `whatsapp_business_messaging` and `whatsapp_business_management`.
4. At least one **approved marketing template** (WhatsApp Manager → Message templates). Approval is Meta's decision.
5. A public HTTPS URL for the webhook (`https://<your-domain>/api/whatsapp/webhook`).

Embedded Signup (Meta's hosted onboarding) additionally needs Tech Provider / app review. The server side of it is built
(`POST /api/whatsapp/account/signup` exchanges the browser's code for a token); the browser launcher (Facebook JS SDK)
is not, so manual connect is the working path today.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `WHATSAPP_MARKETING_PROVIDER` | off | `meta` (real Cloud API) or `mock` (offline: connects, lists three sample templates, "sends" nothing). Unset: the page shows setup guidance and nothing can connect or send. |
| `WHATSAPP_TOKEN_KEY` | none | Encrypts stored access tokens (AES-256-GCM). `openssl rand -base64 32`. Required to connect. Rotating it makes stored tokens unreadable (reconnect). |
| `META_APP_SECRET` | none | Verifies webhook signatures (`X-Hub-Signature-256`) and signs `appsecret_proof`. Without it every webhook call is refused. |
| `META_WEBHOOK_VERIFY_TOKEN` | none | Any string you choose; Meta sends it during the webhook subscribe handshake. |
| `META_APP_ID` | none | Only for Embedded Signup. |
| `META_GRAPH_VERSION` | `v23.0` | Graph API version in the URL. Check Meta's changelog for the version your app should use. |
| `META_GRAPH_URL` | `https://graph.facebook.com` | Override for tests or a proxy. |
| `WHATSAPP_PRICE_PER_MESSAGE` | none | Your per-message rate (Meta's marketing-conversation price for your country). Enables cost estimates. |
| `WHATSAPP_PRICE_CURRENCY` | `INR` | Currency label for the rate. |
| `CRON_SECRET` | existing | Authorises `/api/cron/whatsapp`. |

With `mock`, the webhook secret and verify token default to `mock-app-secret` / `mock-verify-token`.

Database: `npm run db:deploy` for migration `20261019090000_add_whatsapp_marketing` (six tables, row-level security on, no
policy, so only the server reads them).

Scheduling: `vercel.json` runs `/api/cron/whatsapp` **every minute**, which needs a Vercel plan that allows it. Without
it, campaigns still progress while their results dialog is open (the page calls "send next batch" every 5 seconds), but
scheduled campaigns only start when something runs the worker.

### Webhook setup (Meta app → WhatsApp → Configuration)

1. Callback URL: `https://<your-domain>/api/whatsapp/webhook`; verify token: your `META_WEBHOOK_VERIFY_TOKEN`.
2. Subscribe to the **messages** field (delivery statuses and customer replies both arrive under it).
3. Connecting an account in Sitare also subscribes the app to that WABA (`POST /{waba-id}/subscribed_apps`); if that call is
   refused, the page says so and delivery status will not update until it is fixed.

## Trying it locally (no Meta account, nothing sent)

1. In `.env`: `WHATSAPP_MARKETING_PROVIDER=mock`, `WHATSAPP_TOKEN_KEY=<any 32+ char string>`, optionally
   `WHATSAPP_PRICE_PER_MESSAGE=0.8`.
2. Sign in (demo mode is read-only), open **WhatsApp Campaigns**, and connect with any numeric ids and a 20+ character token.
3. Add contacts with consent "Agreed to receive marketing" (or import a CSV).
4. Create a campaign from `festival_offer` (image header: use any public https image link) or `new_arrivals`, review, send.
5. Open Results: messages become **Submitted**. In test mode, "simulate delivered / read" feeds the same webhook handler a real
   callback would use, so you can see Delivered and Read counts and billable-based charges. A contact whose number ends `0000`
   fails as undeliverable; one ending `0429` is always throttled (shows retries, then "gave up after 3 attempts").

## Trying it for real

Use Meta's test number and templates (`hello_world` is pre-approved), add yourself as a verified recipient, expose your dev server
with a tunnel (for example `ngrok http 3000`), set the webhook to the tunnel URL, and use `WHATSAPP_MARKETING_PROVIDER=meta` with
`META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` and `WHATSAPP_TOKEN_KEY`. Send one message to yourself and confirm: the wamid is stored,
`sent`/`delivered`/`read` callbacks arrive and move the row forward, and a STOP reply opts you out.

## Inbox (flag `whatsappInbox`, off)

A two-way inbox in the same page (an **Inbox** tab): customers' messages to the business's number, including replies to
campaigns, and the business's answers. The idea came from the open-source WhatsApp CRM
[wacrm](https://github.com/ArnasDon/wacrm) (MIT); it is written fresh on this module's store, webhook and Cloud client,
so no wacrm code is included.

- **Receiving.** The webhook stores every customer message in the conversation for that number: text, button and list
  replies, and for photos, videos, voice notes, documents, stickers, locations and shared contacts a label plus the
  caption, file name or place. Media files are not downloaded; the inbox says to open WhatsApp to see them. Reactions and
  system notices are skipped. Meta retries webhooks, so a message is stored once, keyed by its id. The customer's WhatsApp
  profile name is kept, and a conversation shows a saved contact's name when the number matches one. A number that is not a
  contact is **not** added to Contacts: a message is not marketing consent.
- **STOP** still opts the sender out as before, and the message is also stored. Only a text or button reply counts; a
  photo captioned "STOP" does not.
- **Replying.** Meta allows a free-form message only within **24 hours of the customer's last message** (the customer
  service window). Inside it the business types a reply; outside it the box is disabled and explains that only an approved
  template can be sent (from Campaigns). The server checks the window too, so the API refuses with `409`. Replying is
  service, not marketing, so it is allowed whatever the contact's marketing consent is.
- **Delivery.** A reply shows a clock until Meta reports it, then one tick (sent), two (delivered), blue (read), or a
  failure with Meta's reason. Statuses move forward only, like campaign messages. A refused reply is stored as failed with
  Meta's reason; a timeout says the message may or may not have arrived and is never re-sent by itself. An expired token
  marks the account invalid.
- **Updates.** The open tab checks for new messages every 10 seconds (no websockets).
- **Test mode** (`WHATSAPP_MARKETING_PROVIDER=mock`): a "pretend a customer writes" bar feeds a message through the same
  handler real webhooks use. Mock replies stay at the clock because nothing reports their delivery.

**Turning it on.** Deploy migration `20261208090000_add_whatsapp_inbox` (tables `WaConversation` and `WaMessage`, RLS on,
no policy) **before** setting `whatsappInbox: true` in `src/lib/features.ts`. With the flag on and the tables missing,
every webhook call would fail with `500`, and Meta would keep retrying, which also holds up STOP and delivery handling.
While the flag is off the webhook does not touch the new tables and the inbox routes answer `404`. No new environment
variables are needed. The Meta app's webhook must be subscribed to the `messages` field (already required for campaigns).

## Rules and why

- **Only opted-in contacts are messaged.** Consent is `opted_in` (with timestamp and source), `unknown` or `opted_out`. New and
  imported contacts default to `unknown`; consent is never inferred (a blank CSV consent cell means unknown). Eligibility is checked when a
  campaign starts **and again at send time**, so an opt-out between queuing and sending is honoured.
- **Opt-out is absolute and per business.** An inbound whole-message STOP / UNSUBSCRIBE / CANCEL / END / QUIT / OPT OUT (and Hindi equivalents)
  opts the sender out in the workspace that owns the number they wrote to, found from the phone number id in Meta's payload. It does
  not touch other businesses (retention's STOP, by contrast, is global to its shared sender). A sentence that merely contains "stop" is
  not an opt-out. A file import never clears an opt-out; only a deliberate edit that records fresh consent (with its source) can, and it is audited.
- **Approved templates only.** The template's wording is fixed by Meta's approval; a campaign supplies the values for its variables
  (and the header media). Template status is re-checked at send time.
- **No plan quotas.** Nothing reads the subscription plan or an invented allowance. Meta's own limits (throughput, messaging tiers,
  per-user marketing limits) are not hidden: they appear as per-recipient failures with Meta's code and reason.
- **Nothing is claimed without evidence.** *Submitted* means Meta accepted the request and returned a message id. *Sent*, *Delivered*,
  *Read* and *Failed-after-submission* exist only because a signed webhook said so, with Meta's timestamp. All counts are derived
  from recipient rows.
- **The browser never calls Meta** and never sees a token. Tokens are encrypted with `aad = workspaceId:whatsapp`, so a value copied to
  another workspace's row cannot be decrypted. Error messages are scrubbed of the token. Nothing logs it.

## How a campaign is delivered

```
Review (nothing sent) → Launch → transition draft→queued (atomic) → recipient rows written (idempotent) → return
Worker (cron every minute, or "send next batch"):
  recover stale `sending` → start due scheduled campaigns → claim ≤25 queued recipients (atomic) → send (5 at a time) → finalize
Meta webhook → verify signature → find workspace by phone number id → move status forward / record pricing / apply STOP
```

- **Never one long request.** Launch only writes the queue and returns. Workers send bounded batches; a campaign of any size is
  drained over many short calls. Several workers may run at once: each recipient is claimed by a compare-and-set, so it is sent once.
- **Idempotency.** `(campaignId, contactId)` is unique, so re-launching or a retried enqueue cannot create a second row. A double click on
  Send launches once (atomic status transition).
- **Retries only where they are safe.** Meta has no idempotency key, so a retry is allowed only when the failure proves the message was not accepted.

| Outcome | Examples | What happens |
|---|---|---|
| Transient (rejected, safe to retry) | HTTP 429, error codes 130429, 131056, 131016, 4, 17, 32, 613, 80007, 5xx with an error body | Back to `queued` with exponential backoff (30 s, 60 s, 2 min…), at most 3 attempts, then `failed` ("gave up after 3 attempts") |
| Permanent | 131026 undeliverable, 131049 not delivered to maintain engagement, 131047, 132000-series template errors, other 4xx | `failed` once with Meta's code and reason; never retried |
| Unknown | Timeout or dropped connection, unreadable 5xx, 200 without a message id | `failed` with **outcome unknown** ("may or may not have been delivered"); never retried automatically, flagged in the results |
| Account-level | Error 190 / HTTP 401 (token expired), 131031, 131042 (account locked / payment), 133010 | The recipient goes back to the queue untouched (the attempt does not count), the **campaign pauses**, the account is marked `invalid` on a token error. After reconnecting, **Resume** continues. |
| Crashed worker | Row stuck in `sending` for 10 minutes | Marked `failed` with outcome unknown. Never re-sent, because it may have gone out. |

- **Cancel** skips everything still waiting; messages already handed to Meta cannot be recalled.
- A scheduled campaign decides its recipients when it **starts**, not when it is scheduled. If the account is disconnected by then it pauses.

## Cost

Meta bills per delivered template message by category and country, separately from Sitare's subscription. Its webhooks say whether a
message is billable and its category, **not an amount**. So:

- **Estimate** (shown at review, stored on the campaign) = eligible recipients × `WHATSAPP_PRICE_PER_MESSAGE`. With no rate set, no estimate is shown.
- **Actual** (results) = messages Meta reported as billable × the same rate, shown as "billable messages reported by WhatsApp × your rate". With no rate,
  the page says it is not available. The billable count and category are stored per recipient.

Subscription billing and Meta charges are independent: there is no coupling to a plan. A future usage-based billing feature can read
`WaCampaignRecipient.billable/pricingCategory` and the campaign's `estimatedCost` without changing this module.

## Code map

| Path | Role |
|---|---|
| `src/lib/whatsapp/` | `types`, `validate`, `consent` (eligibility, audience, opt-out words), `templates` (variables, preview, media check), `pricing`, `status` (forward-only ladder), `errors` (failure classification, backoff), `import` (CSV), `contact-rules` |
| `…/cloud/` | The Cloud API behind an interface: `meta` (real client), `mock` (offline), `index` (config from env) |
| `…/store.ts`, `memory-store.ts`, `prisma-store.ts`, `index.ts` | Persistence behind an interface; memory for demo/tests, PostgreSQL otherwise. Kept out of the main `Repository`. |
| `…/credentials.ts`, `connection.ts` | Encrypted token handling; connect / disconnect / template sync |
| `…/campaigns.ts`, `processor.ts` | Draft, preview, launch, schedule, cancel, resume; the batch worker |
| `…/webhook.ts`, `contacts.ts`, `api.ts`, `schemas.ts`, `overview.ts` | Webhook verify/parse/apply; contact service; route helpers; page data |
| `…/inbox.ts`, `src/components/whatsapp/inbox-panel.tsx` | Inbox: 24-hour window, reply sending, conversation list and thread; the Inbox tab |
| `src/app/api/whatsapp/**`, `src/app/api/cron/whatsapp/` | HTTP routes (see [API.md](API.md)) and the worker cron |
| `src/app/(app)/whatsapp/`, `src/components/whatsapp/` | The page |
| `tests/whatsapp-*.test.ts` | See [TESTING.md](TESTING.md) |

Touch points outside the module: `src/lib/features.ts` (`whatsappMarketing`), `navigation.ts` / `nav-keys.ts` and the `nav` block of both i18n catalogs
(the "WhatsApp Campaigns" entry, hidden when the flag is off), `crypto/secret-box.ts` (a `whatsapp` key purpose), `prisma/schema/distribution.prisma` plus
back-relations in `business.prisma`, the migration, and one cron entry in `vercel.json`.

Audit trail (`WaAuditLog`): account connect/disconnect, contact create/delete/consent changes/imports/opt-outs, campaign create/update/delete/schedule/launch/start/pause/resume/cancel.
Entries carry ids and counts, never tokens, and only the last four digits of a phone number.

## What is and is not verified

Verified by automated tests (`npm test`): consent and eligibility, tenant isolation of every store method, exclusive claiming under concurrent workers,
retry/permanent/unknown/account-level handling, scheduling, cancel and resume, bounded batches, webhook signature checks, forward-only status updates,
pricing capture, tenant-scoped opt-out, token secrecy, Meta request/response shapes against stubbed `fetch`, and the public webhook route handler end to end.
The UI was exercised in headless Edge with seeded data and mocked API replies (rendering, editor preview, review gating, results, filters, no horizontal scroll at phone
width) and the real page in demo mode.

Inbox: parsing of every message type Meta documents, storing each message once, tenant separation, the flag-off path, the 24-hour window, reply
success, refusal, timeout and expired token, forward-only reply statuses, and the signed webhook route are covered by `tests/whatsapp-inbox.test.ts`. The
Inbox tab was run in headless Edge, signed in with a local account on in-memory data and the mock provider: messages arriving, unread counts, opening a
chat, replies by Enter and by button, a two-line reply. The closed-window state of the page was not shown in the browser (it needs 24 hours; the rule
is unit-tested).

**Not verified:** any call to the live Meta API; template approval; the 24-hour window and Meta's tier / per-user marketing limits; delivery callbacks from Meta;
Embedded Signup; the PostgreSQL store against a real database (it type-checks and mirrors the memory store, which the contract tests cover); signed-in
browser flows against the real API (local sign-in is unavailable).

## Known limits

- A status callback that arrives before Sitare has stored the message id (a few milliseconds after sending) is dropped, and Meta is not asked to retry it
  (we answer 200). Rare; a missed `delivered` leaves the message at `submitted`.
- Page text is English (the nav label is in English and Hindi). The Hindi nav label has not been reviewed by a native speaker.
- Header media is a public https link typed in; picking from the asset library is not built. Only image/video/document headers and text body variables
  are supported (no buttons, carousels or location headers).
- Segments are tag-based. There is no saved-segment object or rule builder.
- Per-recipient results are capped at 200 rows per view in the dialog (the API pages up to 500).
- The campaign list loads every campaign's counts; fine for hundreds of campaigns, not tens of thousands.
- The inbox (flag `whatsappInbox`) is off by default. While it is off, only STOP-style replies are acted on; other replies are ignored and not stored.
- Inbox: no media download or sending, no assignment to team members, no notes or quick replies, no search, and no automatic replies. The list shows the
  latest 100 conversations and a thread its latest 200 messages. Campaign messages a customer received are not shown in their conversation.
