## What and why
<!-- One or two sentences. Link the issue. -->

## Lane
<!-- Tick the lane(s) this PR touches. Cross-lane? Tag that lane's owner. -->
- [ ] A: Business & Brand
- [ ] B: Content Intelligence
- [ ] C: Generation
- [ ] D: Distribution & Learning
- [ ] Shared core (`types.ts`, `features.ts`, `navigation.ts`, `data/`, `ui/`, migrations, CI)

## Checklist
- [ ] `npm run check` and `npm run build` pass
- [ ] New logic has a test; new AI features have a deterministic mock (app still works offline)
- [ ] Unfinished work is behind a flag in `src/lib/features.ts`
- [ ] Schema change: migration committed, additive, applies on a fresh database
- [ ] New env var: added to `.env.example` and `docs/CONFIGURATION.md`
- [ ] Docs in `docs/` updated if behaviour, config or API changed
- [ ] No provider SDK called outside the AI abstraction layer; no secrets committed

## How to test
<!-- Steps, or screenshots for UI changes. -->
