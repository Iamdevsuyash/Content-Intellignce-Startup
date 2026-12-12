# Customer Follow-ups (retention) — assisted WhatsApp follow-ups — plan

| | |
|---|---|
| Status | **Phase 0 built; phase 1 foundation built, not run against a live account**; phases 2–3 not started |
| Lane | D Distribution & Learning |
| Flag | `retention` |
| Updated | 2026-10-17 |
| Related | [CONFIGURATION](../guides/CONFIGURATION.md) (*WhatsApp Business API*) · [API](../reference/API.md) · [DATA_MODEL](../reference/DATA_MODEL.md) · [ONBOARDING](ONBOARDING.md) (compliance ruleset) |

## Goal

Clinics and local businesses keep customers by getting back to them: an appointment reminder, a follow-up
that is due, a check-in after months of silence. This module prepares that list and the message; the owner
sends it from their own WhatsApp. It is separate from the content modules: its own flag, routes, tables,
store and tests, and it shares only the workspace, sign-in and UI shell.

## Phases

| Phase | What | Status |
|---|---|---|
| **0 — Assisted sending** | Patient list (manual or CSV), daily "who to message" list, message written in English or Hindi, one tap opens WhatsApp with the text ready | **Built** |
| 1 — WhatsApp Business API | Send template messages through a provider (Gupshup, Interakt, WATI, Twilio or Meta Cloud API), opt-in capture, delivery and read status webhooks, cost tracking | **Foundation built** (provider layer, Twilio adapter and mock, send rules, status and STOP webhook, opt-in button); never run against a live account; opt-in capture UI and cost tracking not yet |
| 2 — Broadcast and FAQ bot | Send generated posts to opted-in patients; a bot for hours, location and booking requests with hand-off to a human | Broadcast: built separately as WhatsApp Campaigns on the Meta Cloud API ([WHATSAPP_MARKETING.md](WHATSAPP_MARKETING.md)); not wired to this patient list. FAQ bot: not started |
| 3 — Learning | Replies, reads and bookings feed the Content Intelligence Engine | Not started |

Phase 0 needs no Meta approval, no per-message fee and no provider account. Its limit is that the owner taps
send, one person at a time. Its purpose is to find out whether clinics want this before building phase 1.

## How phase 0 works

1. **Patients** (`/retention`, Patients tab). Name and WhatsApp number are required. Optional: message
   language (`en` or `hi`, defaulting to the workspace's content language), treatment, last visit, "check in
   after N days", a follow-up date, an appointment time, and whether they agreed to receive messages. Lists
   import from CSV (`Download template` in the dialog): flexible headers, day-first dates, row-level errors
   by line, existing numbers updated rather than duplicated, opt-outs never cleared.
2. **Daily list** (Today tab). `buildDueList` (`src/lib/retention/queue.ts`) turns patients into at most one
   item each, in this priority order:
   - **Reminder**: an appointment today or tomorrow, in the workspace's timezone.
   - **Follow-up**: `followUpOn` is today or earlier.
   - **Review request**: the last visit was today or up to 3 days ago, and the business has a Google review link
     (Settings → Contact, hours & doctors → *Google review link*). "Visited — mark done" sets the last visit to
     today, so the request appears straight after a follow-up is closed. Without a link, none are listed.
   - **Check-in**: `lastVisitOn + recallAfterDays` is today or earlier.
   Someone booked for a later date is not chased. Anyone opted out is never listed. After the owner opens a
   message the person leaves the list for a cooldown (reminder 18 h, follow-up 3 days, review request 180 days,
   check-in 30 days) and returns only if still due.
3. **Message.** Plain service templates in English and Hindi (`messages.ts`), filled with first name, business
   name, treatment and date. The owner can switch language and edit the text before sending.
4. **Send.** "Open in WhatsApp" opens `https://wa.me/<number>?text=…` (the WhatsApp app on a phone, WhatsApp Web
   on a desktop) and records an outreach row. "Visited — mark done" clears a follow-up and sets the last visit
   to today.

## Rules and why

- **Opt-out is absolute.** An opted-out person is excluded from the list, from import updates and from
  recording new outreach (the API returns 409). Delete removes the person and their history.
- **Review requests ask everyone the same way, for honest feedback.** Google's review policy forbids asking only
  satisfied customers or offering anything for a review, and clinics may not solicit praise (NMC testimonial
  rule). The template has no stars, rewards or "happy" wording, and a test checks it against the clinic
  ruleset. Sitare does not filter who is asked by how their visit went.
- **Templates stay plain.** No offers, discounts, claims about results or comparisons. For doctors these are
  advertising under the NMC 2026 notice (see `src/lib/compliance`); reminders and
  follow-ups to existing patients are service messages. A test asserts the templates avoid such words. When
  phase 2 sends promotional content, run it through the same compliance check.
- **Consent is recorded, not enforced, for assisted (wa.me) sends.** The owner is messaging their own patients
  from their own number. A "consent not recorded" badge is shown. **API sends do enforce it**: nothing goes
  through a provider unless the contact has `consent: confirmed`, because WhatsApp's rules and India's DPDP Act
  (patient contact and visit data is sensitive) require it.
- **Dates are calendar strings** (`YYYY-MM-DD`) in the workspace's timezone; the appointment is an instant.
  "Today" and "tomorrow" follow the workspace's calendar, not the server's.

## Phase 1 foundation: sending through the WhatsApp Business API

Optional and off by default. Setting `WHATSAPP_PROVIDER` (see docs/guides/CONFIGURATION.md) adds a **Send via API** button
beside "Open in WhatsApp" on each Today card; without it the page is exactly phase 0. It is behind the same
`retention` flag, and the assisted flow is unchanged and still the default path.

**Layers.** The Today card calls `POST /api/retention/send`; `sendViaApi` (`src/lib/retention/send.ts`) applies the rules;
a `WhatsAppProvider` (`src/lib/retention/providers`) carries the message. Providers: `twilio` (Twilio WhatsApp REST API) and
`mock` (deterministic, sends nothing). A provider implements three things: `send` (template or free-form message),
`parseWebhook` (verify the signature and turn the call into delivery-status and inbound-message events) and `isOptOut`
(whether a reply means stop). Adding Meta Cloud API, Gupshup or WATI means one new file and a registry line.

**Rules enforced on every API send, in this order** (a refusal is logged, not silently dropped):

1. The contact exists in this workspace (else 404).
2. Not opted out. Opt-out is absolute here too.
3. `consent` is `confirmed`.
4. Not messaged within the cooldown for that kind (reminder 18 h, follow-up 3 days, check-in 30 days). Rows from any
   channel count (a wa.me link the owner opened included); `failed` and `blocked` rows do not, so a failure can be retried.
5. The text passes the workspace's compliance check (`src/lib/compliance`; NMC rules for clinics). Post copy only warns,
   because the doctor reads and decides. An API send is blocked instead: it goes out on a tap with no second look.
   With no ruleset set, nothing is checked.
6. The attempt is recorded as `pending` *before* the provider is called (so a double tap or a crash cannot message the
   person twice), then updated to `queued`/`sent` with the provider's message id, or to `failed` with the reason. There is
   no automatic retry: repeating a send after a dropped connection could deliver it twice.

Every attempt, blocked ones included, is a `RetentionOutreach` row with `channel: whatsapp-api` and a `status`.

**Templates.** WhatsApp lets a business start a conversation, or write after 24 hours of silence, only with a template
approved by WhatsApp. Create templates for the three kinds in the provider's console and set
`WHATSAPP_TEMPLATE_<KIND>[_<LANG>]`; Sitare fills `{{1}}` first name, `{{2}}` business, `{{3}}` treatment, `{{4}}` date or time.
When a template is used its wording is what is sent (the owner's edits to the text are not), and the row records Sitare's
own rendering of that message. Without a template the message goes as free-form text, which only reaches people who
messaged the business in the last 24 hours; otherwise the provider refuses it and the row is `failed`.

**Delivery and STOP (`POST /api/retention/webhook`).** The provider calls it for delivery states and inbound replies.
The signature is verified first (Twilio: HMAC-SHA1 of the URL in `WHATSAPP_WEBHOOK_URL` plus the sorted form parameters,
keyed by the Auth Token); an unverifiable call changes nothing. Statuses only move forward (`queued` → `sent` →
`delivered` → `read`; `failed` ends anything not yet delivered), so repeated or out-of-order callbacks are harmless. A reply
that is exactly STOP, UNSUBSCRIBE, CANCEL, END, QUIT, OPT OUT and similar (and Hindi equivalents, `src/lib/retention/providers/keywords.ts`)
opts the sender out. The sender number is shared by all workspaces on a deployment, so that opts the phone number out in every
workspace. A sentence that merely contains "stop" is not an opt-out. Opting back in is a manual act by the owner.

**Not proven.** The Twilio adapter is written to Twilio's documentation and exercised only against stubbed `fetch`
responses and the documented signature algorithm. It has never sent a real message or received a real callback. Run it
against the Twilio WhatsApp sandbox, and check template approval and the 24-hour window behaviour, before relying on it.

**Known limits.** Two simultaneous sends to the same person could both pass the cooldown check before either records
(no transaction); the pending-row design makes this rare, not impossible. A provider outage leaves `pending` rows, which hold the cooldown until
someone looks (they are visible in the outreach log). There is no cost tracking or opt-in capture flow yet.

## Code map

| Path | Role |
|---|---|
| `src/lib/retention/` | Pure logic: `phone`, `dates`, `validate`, `csv`, `messages`, `queue`, `status` (delivery-status rules); `store` (interface), `memory-store`, `prisma-store`; `index.ts` picks the store; `api.ts` shared route setup; `demo.ts` sample patients |
| `src/lib/retention/providers/` | WhatsApp Business API layer: `types` (the `WhatsAppProvider` contract), `mock`, `twilio`, `keywords` (opt-out words), `index` (config from env, registry, templates) |
| `src/lib/retention/send.ts`, `webhook.ts` | `sendViaApi` (consent, opt-out, cooldown, compliance, logging) and `applyWebhookEvents` (status updates, STOP) |
| `src/app/api/retention/` | `contacts`, `contacts/[id]`, `import`, `due`, `outreach`, `send`, `webhook` — see docs/reference/API.md |
| `src/app/(app)/retention/` and `src/components/retention/` | The page: Today and Patients tabs, patient dialog, CSV import |
| `tests/retention.test.ts` | Phone and date handling, CSV, templates, list rules, store isolation |
| `tests/retention-whatsapp.test.ts` | Providers (mock, Twilio against stubbed fetch), signatures, opt-out words, status rules, send rules, webhook handling |

The store is **not** part of the main `Repository`, so the module can be added or removed without touching it.
`getRetentionStore` follows the main repository's choice: PostgreSQL when it is in use, otherwise an
in-process store (the demo workspace always uses it, seeded with made-up patients; data is lost on restart).

## Touch points outside the module

- `src/lib/features.ts`: the `retention` flag.
- `src/lib/navigation.ts`, `src/lib/nav-keys.ts` and the `nav` block of both i18n catalogs: the "Customer Follow-ups" sidebar entry, hidden when the flag is off.
- `prisma/schema/distribution.prisma`: `RetentionContact` and `RetentionOutreach`, plus one back-relation line on `Workspace` (in `business.prisma`).
  Migration `20261013090000_add_retention` creates both tables with row-level security on and no policy (only
  the server reads patient data). Migration `20261014090000_add_retention_whatsapp_api` adds the API send columns
  (`status`, `provider`, `providerMessageId`, `error`, `updatedAt`) to `RetentionOutreach` and a phone index.
  Run `npm run db:deploy` before using the page against Postgres.

## Open work and non-goals

- A live-verified WhatsApp provider integration; template submission; cost tracking; a patient opt-in capture flow (phase 1 remainder).
- Appointment booking, a calendar, or clinic software integration. Sitare does not become a clinic CRM; dates
  come from the owner or a CSV export.
- Bulk sending. Each message, by link or by API, is one tap by a person on one card.
- Medical content in messages. Templates mention a treatment name only.
- Server-written text in Hindi: API and CSV-import error messages stay English (the page's own labels, dialogs and
  toasts are in the catalogs; see below).

## Navigation and Hindi

The sidebar entry uses the typed nav key `retention` (`src/lib/nav-keys.ts`) with `nav.retention` and
`nav.descRetention` in the English and Hindi catalogs, so the sidebar, top bar, command palette and mobile
drawer show the Hindi label. The page body (headings, tabs, buttons, dialogs, empty states, toasts) reads from the
`retention` block of both catalogs; message templates are separately bilingual. The "why is this person listed" line
is built from `DueItem.reasonCode` and `reasonDays` in the interface language (`reason` stays English for logs and
tests). The Hindi in the `retention` block has **not been reviewed by a native speaker** (see `HI_NEEDS_NATIVE_REVIEW`). It is not in the five-item phone bottom bar; phones
reach it from the menu drawer.
