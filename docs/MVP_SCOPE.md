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
| `feature/onboarding` (with the onboarding UI) | `/retention` Patient Follow-ups (assisted WhatsApp reminders and recalls), `/api/retention/*`; see docs/RETENTION.md | `retention` |
| `feature/publishing` | `/api/publish`, `/api/social/connection`, the Publish panel in the generator and the Connections card in Settings; the insights cron (`performance`) | `publishing`, `performance` |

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
