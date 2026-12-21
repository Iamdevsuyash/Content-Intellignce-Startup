# MVP scope and feature branches

The MVP goal (see CLAUDE.md) is **Business Profile + Business Assets + Content Topic → a publishable,
branded image or short video**. The MVP is seven modules: the four below, the Video Studio, which
covers the video half of that goal when the owner brings their own footage, and the two WhatsApp modules
(Customer Follow-ups and WhatsApp Campaigns), which bring customers back once the content is out. Anything else is **off**,
either as flagged code on `main` or on a `feature/*` branch.

## The MVP (on `main`, flag on or not flagged)

| Module | Routes |
|---|---|
| Business & brand profile | `/onboarding`, `/settings` |
| Brand Assets | `/assets`, `/api/assets/*` |
| Content Ideas | `/ideas`, `/api/ai/trends`, trend fetcher `/api/cron/trends/*` |
| AI Generator (home after sign-in) | `/generator`, `/api/ai/generate`, `/api/ai/optimize` |
| Video Studio (manual editor for the owner's own footage) | `/editor`, `/api/editor/*` (flag `videoEditor`, [plan](plans/VIDEO_EDITOR.md)) |
| Customer Follow-ups (assisted WhatsApp reminders and recalls) | `/retention`, `/api/retention/*` (flag `retention`, [plan](plans/RETENTION.md)) |
| WhatsApp Campaigns (bulk, consent-gated sends through the Meta Cloud API) | `/whatsapp`, `/api/whatsapp/*`, `/api/cron/whatsapp` (flag `whatsappMarketing`, [plan](plans/WHATSAPP_MARKETING.md)) |

Plus the landing page, login/auth, demo mode and `/api/ai/config`.

The Video Studio is part of the MVP and its flag is **on** (`videoEditor: true`). It is not finished: the
polish is still open (the rule-based tips strip, meme image posts with a caption and memes in the video
are built, [plan](plans/VIDEO_EDITOR.md)), and it counts as MVP work. The
flag stays as a kill switch, so an unfinished part can be hidden without a revert.

Customer Follow-ups and WhatsApp Campaigns are also in the MVP and their flags are **on** (`retention: true`,
`whatsappMarketing: true`). Both are kill switches in the same way. Campaigns have only run against the offline
`mock` mode, never live Meta, and Follow-ups have not run live through Twilio, so verification with a real
WhatsApp Business Account is still open ([plans](plans/README.md)).

## Built on `main`, off for the MVP

These modules were built on `main` after the branch split and are **not** in the MVP (flags `false` in
`src/lib/features.ts`). Their code, routes and migrations stay on `main` and every entry point checks the
flag (pages 404, API routes return 404 or skip), so turning a module on is a one-line flag change. They stay
here rather than moving to branches because they share the database schema, the publish/retention
libraries and the Ideas and generator screens with the MVP, and because new in-progress work merges to
`main` behind a flag ([TEAM.md](TEAM.md)). Two things still run while their flags are off: the migrations,
and the `/api/cron/insights/sync` schedule in `vercel.json`, which returns `skipped` while `performance` is off.

| Module | Routes | Flag | Plan |
|---|---|---|---|
| Publishing and learning (publish or schedule posts, read results back into recommendations) | `/api/publish`, `/api/social/connection`, the Publish panel in the generator, the Connections card in Settings, the insights cron | `publishing`, `performance` | [ARCHITECTURE](reference/ARCHITECTURE.md) |
| Business Co-worker (weekly brief and chat) | `/coworker`, `/api/coworker/*` | `coworker` | — |
| Customers (customer list, tips, the public customer page and its assistant) | `/customers`, `/c/[token]`, `/api/customers/*`, `/api/portal/*`, `/api/assistant/settings` | `customers` | — |
| Appointments | `/appointments`, `/api/appointments/*` | `appointments` | — |
| Stock & Margins | `/stock`, `/api/stock/*` | `stock` | — |
| WhatsApp inbox (read customers' messages, reply within 24 hours) | The Inbox tab on `/whatsapp`, `/api/whatsapp/inbox/*` | `whatsappInbox` | [WHATSAPP_MARKETING](guides/WHATSAPP_MARKETING.md#inbox-flag-whatsappinbox-off) |
| Hinglish trend ideas for every business (businesses whose customers speak Hindi get them without the flag) | `/ideas`, the trend match cron | `hinglishIdeas` | [TRENDS](plans/TRENDS.md) |
| Paid plans (plan page, plan switch, the plan line in Settings). Every workspace is on `starter` until billing exists; the plan gates only the modules above | `/plan`, `/api/plan` | `plans` | `src/lib/plans.ts` |
| Plan payments by UPI QR, confirmed by a billing admin (needs `plans` on too) | `/plan`, `/billing-admin`, `/api/billing/*`, `/api/cron/billing` | `billing` | [BILLING](guides/BILLING.md) |
| (part of the AI Generator, flag on as a kill switch) *Post on Google*: a finished image post as a Google Business Profile update, posted by hand | the generator result | `googlePost` | [FEATURES](reference/FEATURES.md) |
| Drugs and Magic Remedies Act findings for homeopathy and Ayurveda clinics (off until legal review) | quality check, Follow-ups, Ideas filtering | `ayushRules` | [LIMITATIONS](reference/LIMITATIONS.md) |
| WhatsApp tracking links on posts (off until the `WaLink` migration is deployed) | The *WhatsApp link for this post* panel under a finished post, `/api/wa-links`, the public `/w/<code>` | `waLinks` | [USER_GUIDE](guides/USER_GUIDE.md) |

Pages of these modules 404 through `FeatureGate` and their API routes through `requireFeature` while the
module's flag is off (`moduleEnabled` in `src/lib/plans.ts`).

Onboarding, the Hindi/English interface and clinic compliance are part of the Business Profile module, not
flagged. `src/lib/features.ts` is the source of truth for the live values.

Set a flag to `true` to show a module, or back to `false` to hide it; nothing else changes. Moving a module
into or out of the MVP means changing its flag, this document, the USER_GUIDE and FEATURES pages, and the scope
line in CLAUDE.md in the same PR, so they cannot drift apart again.

Backend libraries stay on `main` even where only an optional module calls them today: AI services
(`src/lib/ai/services/*`), analytics aggregation, the scoring heuristic, the data repositories and the
full Prisma schema. Content Ideas, the generator and the pipeline use them, and the database is
already migrated, so dropping tables would need a destructive migration.

## Optional modules

| Branch | Restores | Flag |
|---|---|---|
| `feature/dashboard` | `/dashboard` Overview, `/api/ai/analyze`; makes `/dashboard` the home again | `dashboard` |
| `feature/analytics` | `/analytics`, `/api/ai/analyze-post` | `analytics` |
| `feature/trends` | `/trends` page (trend names on Ideas become links) | `trends` |
| `feature/predict` | `/predict`, `/api/ai/predict`; Predict buttons on Ideas and the generator | `predict` |
| `feature/competitors` | `/competitors`, `/api/competitors`, `/api/ai/competitors` | `competitors` |
| `feature/calendar` | `/calendar`, `/api/calendar`, `/api/ai/strategy`; Add-to-calendar buttons | `calendar` |
| `feature/strategist` | `/strategist`, `/api/ai/chat`; "Ask Strategist" button | `strategist` |

The code as it was before the split is tagged `archive/pre-mvp-main`.

## How it works

`src/lib/features.ts` holds one boolean per optional module; the `feature/*` ones are `false` on `main`. Shared UI on
`main` (sidebar, command palette, top bar, Ideas cards, generator result, post-login redirects via
`HOME_PATH`) checks these flags instead of linking to a module directly.

Each `feature/<key>` branch only:

1. adds back that module's own files (pages, components, API routes), and
2. flips its own flag to `true`.

Inside a restored module, links to *other* optional modules are flag-checked too (e.g. Trends shows
"Add to calendar" only when `calendar` is on), so any single branch works on its own.

## Merging a module back

```bash
git checkout main
git merge feature/predict
npm run check
```

Branches merge in any order without conflicts: they add disjoint files and each flips a different
line in `features.ts` (the comment line between flags keeps git's merges apart, so keep that layout
when adding new flags). `feature/trends` and `feature/predict` both add the same
`src/components/predict/calendar-actions.ts`; git merges identical additions cleanly.

If a branch falls behind `main`, refresh it with `git checkout feature/<key> && git merge main`.

To add a new optional module, add a flag (with its comment line) to `features.ts`, tag its nav item
with `feature: "<key>"`, and gate any links to it from shared pages.

Who works on which module, and the branching rules for day-to-day work, are in [TEAM.md](TEAM.md). New in-progress features there
merge to `main` behind a flag; the `feature/*` branches above stay for the optional modules.
