# Sitare — Verification & Testing

Verification for this MVP is deliberately lightweight and offline: static analysis plus a small-sample unit suite that exercises the data generator, the scoring heuristic, the AI provider layer and every AI service in mock mode. No dev server, database or external API is required.

## Commands

| Command | What it checks |
|---|---|
| `npm run typecheck` | `tsc --noEmit` across the whole project |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `npm run test` | Node's built-in test runner via `tsx` over `tests/*.test.ts` |
| `npm run check` | All three, in order |
| `npm run trends:scan` | **Live** scrape of every trend source for a business/location: source health, top trends, matches (needs network) |
| `npm run trends:pipeline` | **Live** end to end: register a business → scan → match → generate a branded post into `.data/` (needs network) |

`npm run test` passes `--conditions=react-server` to Node so the `server-only` guard used by server modules resolves to a no-op outside React (the same condition React itself uses for Server Components).

## Test suites (small sample)

### `tests/demo-data.test.ts`
- Volumes: 50 posts, ≥180 daily metrics, 12 trends, 5 competitors, ≥15 calendar items.
- Determinism: regenerating the dataset yields identical output (stable server/client renders).
- Calibration: last metric date equals the demo "today" (2026-09-03) and follower count matches the workspace.
- Consistency (10-post sample): impressions ≥ reach, engagements ≤ reach, scores within 0–100.
- Trends: all four labels (Rising, Growing, Exploding, Early Opportunity) present; 12-week history; ≥3 content ideas each.
- Competitors: 26-week follower history ending at current followers; 8 recent posts; format mix sums to ~100.

### `tests/scoring.test.ts`
- Score is bounded, seven factors with weights summing to 1, every factor has an explanation.
- A strong educational reel at 7 PM outranks a promotional image at 3 AM and the weak idea receives concrete improvements.
- Hook pattern scoring, trend matching and category inference behave as designed.

### `tests/ai-layer.test.ts`
- No configuration → mock provider; keys auto-detect the provider; per-request overrides win.
- Comma-separated key pools round-robin and a 429 puts the failing key into cooldown.
- `describeConfig()` never leaks raw keys.
- JSON extraction handles fenced, prefixed and bare JSON; Zod validation rejects out-of-range output.

### `tests/ai-services.test.ts`
All nine services run in mock mode against the demo workspace and their outputs are validated against the same Zod schemas used for live LLM output:
`analyzeContent`, `analyzePost`, `discoverTrends`, `generateContentIdeas`, `predictPerformance`, `analyzeCompetitors`, `generateContentStrategy`, `optimizeContent`, `strategistChat` (all six core questions).

### `tests/brand-assets-generations.test.ts`
Brand profile form parsing, brand defaults/merging, and workspace scoping of assets and generations.

### `tests/asset-storage.test.ts`
Image format and dimension detection from file headers (PNG, JPEG, WebP), upload limits, asset metadata validation, the local storage driver (including path-traversal rejection) and logo selection in the brand form.

### `tests/pipeline-stages.test.ts`
Script and storyboard stages: deterministic, schema-valid mocks built from the workspace (no hard-coded business data), brand/tone/language/feedback injected into prompts (LLM stubbed at `fetch`), hashtag normalisation, mock fallback on invalid model JSON, storyboard text always copied from the script with headline and CTA guaranteed, logo placement dropped when no logo exists, and text-free background prompts with the brand palette.

### `tests/asset-selection.test.ts`
Asset-selection stage: keyword extraction, upscale/crop fit per template slot, filtering of logos, generated, video and too-small assets, usage penalty, the business's own pick used without a model call, generation without a model call when nothing is usable, mock rule choice, logo resolution, the keyed LLM shortlist mapped back to real ids (stubbed at `fetch`), LLM choosing to generate, and fallback to the rule choice on an unknown key.

## Latest full run (2026-09-04)

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 problems |
| `npm run test` | 27 tests, 5 suites, 27 pass, 0 fail |
| `next build` | Compiled successfully; 11 static + all dynamic routes generated |
| Runtime smoke (`next start`, curl) | All 12 pages + deep links (`?post=`, `?trend=`, `?idea=&format=`) → 200; `/demo` → 307 to `/dashboard`; unknown route → 404; every GET/POST API route returned `{data}`; invalid body → 400 with Zod messages; no server errors logged |

Smoke-test detail: `POST /api/ai/predict` scored a sample idea 67/B with the seven-factor breakdown; `/api/ai/generate`, `/api/ai/chat`, `/api/ai/strategy`, `/api/ai/trends` returned schema-valid mock output; `/api/calendar` and `/api/competitors` accepted upserts. `POST /api/ai/config` correctly reported "No AI provider configured" because no key is set.

## Not verified

- No browser-based visual check was performed; run `npm run dev` and open http://localhost:3000 → Try Demo to review the UI.

- Database seeding (`npm run db:push && npm run db:seed`) requires a reachable `DATABASE_URL`; the local PostgreSQL 18 service is running but its password was not available to this session, so the Prisma path is implemented and type-checked but not executed against a live database.
- Live LLM calls were not made; provider adapters are implemented against the documented Anthropic Messages, OpenAI Chat Completions and Gemini `generateContent` HTTP APIs. Use *Settings → AI Provider → Test connection* once a key is available.
