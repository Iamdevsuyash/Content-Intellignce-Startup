# Contributing

Thanks for working on Sitare. The short version:

1. Read [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) for layout and conventions.
2. Create a branch per change.
3. Before opening a pull request run:

   ```bash
   npm run check    # typecheck + lint + tests
   npm run build
   ```

   All three must pass. The lint config includes React Compiler rules; see the guide for the two that bite most often.
4. Keep the product demoable offline: every new AI feature needs a deterministic `mock` that returns schema-valid output, and every new page needs `loading.tsx` and an empty state.
5. Never commit `.env` or API keys. `.env.example` documents variables without values.
6. Update the relevant document in `docs/` when behaviour, configuration or the API changes.

## Commit messages

Use the imperative mood with a short scope, e.g. `calendar: persist drag-and-drop moves`, `ai: add Mistral provider`.

## Reporting issues

Include the route, what you expected, what happened, the AI badge state (offline vs provider), and whether `DATABASE_URL` was set.
