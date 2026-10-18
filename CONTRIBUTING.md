# Contributing

Several people work on Sitare in parallel. Read [docs/TEAM.md](docs/TEAM.md) for the working agreement and
the rules for shared files; this page is the checklist.

## Workflow

0. Using an AI assistant? Start the session with the shared prompt in [docs/guides/AI_KICKOFF_PROMPT.md](docs/guides/AI_KICKOFF_PROMPT.md).
1. Read [docs/guides/DEVELOPER_GUIDE.md](docs/guides/DEVELOPER_GUIDE.md) for layout and conventions.
2. Branch from an up-to-date `main`: `<short-topic>` (`scene-regeneration`, `trend-dedup`,
   `logo-upload`, `instagram-reels`). Keep it to a day or three; rebase on `main` daily.
3. Keep the PR small (under roughly 400 changed lines). Unfinished work goes behind a flag in
   `src/lib/features.ts`.
4. Before opening a pull request run:

   ```bash
   npm run check    # typecheck + lint + tests
   npm run build
   ```

   All three must pass; CI runs the same. The lint config includes React Compiler rules; see the guide for the two that bite most often.
5. Open the PR with the template and get one approval from a CODEOWNER. Squash-merge. Don't merge your own
   PR unreviewed.
6. Keep the product demoable offline: every new AI feature needs a deterministic `mock` that returns schema-valid output, and every new page needs `loading.tsx` and an empty state.
7. Never commit `.env` or API keys. `.env.example` documents variables without values.
8. Update the relevant document in `docs/` when behaviour, configuration or the API changes.

## Database

Use your own database (`docker compose up -d db`, or a personal Supabase project), never the shared one. The
Prisma schema is split by area in `prisma/schema/`; edit the file for the models you change. Migrations are additive:
`npm run db:migrate -- --name <what_changed>`, commit the generated folder, never edit one that is on `main`.
Details in [docs/TEAM.md](docs/TEAM.md#database).

## Commit messages

Use the imperative mood with a short scope, e.g. `calendar: persist drag-and-drop moves`, `ai: add Mistral provider`.

## Reporting issues

Use the issue templates. Include the route, what you expected, what happened, the AI badge state (offline vs provider), and whether `DATABASE_URL` was set.
