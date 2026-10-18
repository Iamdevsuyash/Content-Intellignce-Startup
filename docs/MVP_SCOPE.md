# MVP scope and feature branches

The MVP goal (see CLAUDE.md) is **Business Profile + Business Assets + Content Topic → a publishable,
branded post**. `main` ships only the modules that serve that loop; everything else lives on its own
branch, ready to merge back.

## On `main`

| Module | Routes |
|---|---|
| Business & brand profile | `/onboarding`, `/settings` |
| Brand Assets | `/assets`, `/api/assets/*` |
| Content Ideas | `/ideas`, `/api/ai/trends`, trend fetcher `/api/cron/trends/*` |
| AI Generator (home after sign-in) | `/generator`, `/api/ai/generate`, `/api/ai/optimize` |

Plus the landing page, login/auth, demo mode and `/api/ai/config`.

Two further modules were merged into `main` on 2026-10-14 and are **on** by default (flags `true` in
`src/lib/features.ts`), because they close the product loop:

| Module | Routes | Flag |
|---|---|---|
| Patient Follow-ups (assisted WhatsApp reminders and recalls; see docs/RETENTION.md) | `/retention`, `/api/retention/*` | `retention` |
| WhatsApp Campaigns (bulk, consent-gated sends through the Meta Cloud API; see docs/WHATSAPP_MARKETING.md) | `/whatsapp`, `/api/whatsapp/*`, `/api/cron/whatsapp` | `whatsappMarketing` |
| Publishing and learning (publish or schedule posts, read results back into recommendations) | `/api/publish`, `/api/social/connection`, the Publish panel in the generator, the Connections card in Settings, the insights cron | `publishing`, `performance` |

Set a flag to `false` to hide a module; nothing else changes. The remaining optional modules below stay on
their own branches with their flags off.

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

`src/lib/features.ts` holds one boolean per optional module, all `false` on `main`. Shared UI on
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
