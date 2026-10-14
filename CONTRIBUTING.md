# Contributing

Four people work on Sitare in parallel, each owning one lane of the product loop. Read
[docs/TEAM.md](docs/TEAM.md) for the lanes, the ownership map and the rules for shared files; this page is
the checklist.

| Lane | Owns |
|---|---|
| A. Business & Brand | Profile, onboarding, auth, assets, i18n, settings, landing |
| B. Content Intelligence | Trends, Content Ideas, scoring, optional intelligence modules |
| C. Generation | Pipeline, AI abstraction layer, video/audio, quality control, generator UI |
| D. Distribution & Learning | Publishing, analytics, insights, retention |

## Workflow

0. Using an AI assistant? Start the session with the shared prompt in [docs/AI_KICKOFF_PROMPT.md](docs/AI_KICKOFF_PROMPT.md).
1. Read [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) for layout and conventions.
2. Branch from an up-to-date `main`: `<lane>/<short-topic>` (`gen/scene-regeneration`, `intel/trend-dedup`,
   `biz/logo-upload`, `dist/instagram-reels`). Keep it to a day or three; rebase on `main` daily.
3. Keep the PR small (under roughly 400 changed lines). Unfinished work goes behind a flag in
   `src/lib/features.ts`.
4. Before opening a pull request run:

   ```bash
   npm run check    # typecheck + lint + tests
   npm run build
   ```

   All three must pass; CI runs the same. The lint config includes React Compiler rules; see the guide for the two that bite most often.
5. Open the PR with the template, tag the owner of any lane you touched besides your own, and get one
   approval from a CODEOWNER. Squash-merge. Don't merge your own PR unreviewed.
6. Keep the product demoable offline: every new AI feature needs a deterministic `mock` that returns schema-valid output, and every new page needs `loading.tsx` and an empty state.
7. Never commit `.env` or API keys. `.env.example` documents variables without values.
8. Update the relevant document in `docs/` when behaviour, configuration or the API changes.

## Database

Use your own database (`docker compose up -d db`, or a personal Supabase project), never the shared one. The
Prisma schema is split per lane in `prisma/schema/`; edit your lane's file. Migrations are additive:
`npm run db:migrate -- --name <what_changed>`, commit the generated folder, never edit one that is on `main`.
Details in [docs/TEAM.md](docs/TEAM.md#database).

## Commit messages

Use the imperative mood with a short scope, e.g. `calendar: persist drag-and-drop moves`, `ai: add Mistral provider`.

## Reporting issues

Use the issue templates. Include the route, what you expected, what happened, the AI badge state (offline vs provider), and whether `DATABASE_URL` was set.
