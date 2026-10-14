# Retention — assisted WhatsApp follow-ups (flag `retention`)

Clinics and local businesses keep customers by getting back to them: an appointment reminder, a follow-up
that is due, a check-in after months of silence. This module prepares that list and the message; the owner
sends it from their own WhatsApp. It is separate from the content modules: its own flag, routes, tables,
store and tests, and it shares only the workspace, sign-in and UI shell.

## Phases

| Phase | What | Status |
|---|---|---|
| **0 — Assisted sending** | Patient list (manual or CSV), daily "who to message" list, message written in English or Hindi, one tap opens WhatsApp with the text ready | **Built** |
| 1 — WhatsApp Business API | Send template messages through a provider (Gupshup, Interakt, WATI, Twilio or Meta Cloud API), opt-in capture, delivery and read status webhooks, cost tracking | Not started |
| 2 — Broadcast and FAQ bot | Send generated posts to opted-in patients; a bot for hours, location and booking requests with hand-off to a human | Not started |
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
   - **Check-in**: `lastVisitOn + recallAfterDays` is today or earlier.
   Someone booked for a later date is not chased. Anyone opted out is never listed. After the owner opens a
   message the person leaves the list for a cooldown (reminder 18 h, follow-up 3 days, check-in 30 days) and
   returns only if still due.
3. **Message.** Plain service templates in English and Hindi (`messages.ts`), filled with first name, business
   name, treatment and date. The owner can switch language and edit the text before sending.
4. **Send.** "Open in WhatsApp" opens `https://wa.me/<number>?text=…` (the WhatsApp app on a phone, WhatsApp Web
   on a desktop) and records an outreach row. "Visited — mark done" clears a follow-up and sets the last visit
   to today.

## Rules and why

- **Opt-out is absolute.** An opted-out person is excluded from the list, from import updates and from
  recording new outreach (the API returns 409). Delete removes the person and their history.
- **Templates stay plain.** No offers, discounts, claims about results or comparisons. For doctors these are
  advertising under the NMC 2026 notice (see `src/lib/compliance` on `feature/onboarding`); reminders and
  follow-ups to existing patients are service messages. A test asserts the templates avoid such words. When
  phase 2 sends promotional content, run it through the same compliance check.
- **Consent is recorded, not enforced, in phase 0.** The owner is messaging their own patients from their own
  number. A "consent not recorded" badge is shown. Phase 1 will require recorded consent before any API send,
  because WhatsApp's rules and India's DPDP Act (patient contact and visit data is sensitive) require it.
- **Dates are calendar strings** (`YYYY-MM-DD`) in the workspace's timezone; the appointment is an instant.
  "Today" and "tomorrow" follow the workspace's calendar, not the server's.

## Code map

| Path | Role |
|---|---|
| `src/lib/retention/` | Pure logic: `phone`, `dates`, `validate`, `csv`, `messages`, `queue`; `store` (interface), `memory-store`, `prisma-store`; `index.ts` picks the store; `api.ts` shared route setup; `demo.ts` sample patients |
| `src/app/api/retention/` | `contacts`, `contacts/[id]`, `import`, `due`, `outreach` — see docs/API.md |
| `src/app/(app)/retention/` and `src/components/retention/` | The page: Today and Patients tabs, patient dialog, CSV import |
| `tests/retention.test.ts` | Phone and date handling, CSV, templates, list rules, store isolation |

The store is **not** part of the main `Repository`, so the module can be added or removed without touching it.
`getRetentionStore` follows the main repository's choice: PostgreSQL when it is in use, otherwise an
in-process store (the demo workspace always uses it, seeded with made-up patients; data is lost on restart).

## Touch points outside the module

- `src/lib/features.ts`: the `retention` flag.
- `src/lib/navigation.ts`, `src/lib/nav-keys.ts` and the `nav` block of both i18n catalogs: the "Patient Follow-ups" sidebar entry, hidden when the flag is off.
- `prisma/schema.prisma`: `RetentionContact` and `RetentionOutreach`, plus one back-relation line on `Workspace`.
  Migration `20261013090000_add_retention` creates both tables with row-level security on and no policy (only
  the server reads patient data). Run `npm run db:deploy` before using the page against Postgres.

## Not built (deliberately)

- Any WhatsApp API, provider account or webhook (phase 1).
- Appointment booking, a calendar, or clinic software integration. Sitare does not become a clinic CRM; dates
  come from the owner or a CSV export.
- Bulk sending. Each message is one tap by a person.
- Medical content in messages. Templates mention a treatment name only.
- Server-written text in Hindi: API and CSV-import error messages stay English (the page's own labels, dialogs and
  toasts are in the catalogs; see below).
- Reply tracking: Sitare cannot see replies to messages sent from the owner's own WhatsApp.

## Navigation and Hindi

The sidebar entry uses the typed nav key `retention` (`src/lib/nav-keys.ts`) with `nav.retention` and
`nav.descRetention` in the English and Hindi catalogs, so the sidebar, top bar, command palette and mobile
drawer show the Hindi label. The page body (headings, tabs, buttons, dialogs, empty states, toasts) reads from the
`retention` block of both catalogs; message templates are separately bilingual. The "why is this person listed" line
is built from `DueItem.reasonCode` and `reasonDays` in the interface language (`reason` stays English for logs and
tests). The Hindi in the `retention` block has **not been reviewed by a native speaker** (see `HI_NEEDS_NATIVE_REVIEW`). It is not in the five-item phone bottom bar; phones
reach it from the menu drawer.
