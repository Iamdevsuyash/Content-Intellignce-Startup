# Developer guide

How the code is organised, the conventions it follows, and recipes for extending it. Read [ARCHITECTURE.md](../reference/ARCHITECTURE.md) first for the big picture.

## Repository layout

The tree below is a simplified sketch from the first build. For what exists under `src/lib` today, list the
directory itself; for the docs folders, see [docs/README.md](../README.md).

```
.
├── Details.txt                 Original product specification
├── README.md, docs/            Documentation
├── package.json                Scripts (dev, build, check, db:*)
├── next.config.ts, tsconfig.json, eslint.config.mjs, postcss.config.mjs
├── components.json             shadcn/ui configuration (radix, nova preset)
├── prisma.config.ts            Prisma CLI config (schema path, seed command, datasource URL)
├── prisma/
│   ├── schema/                 PostgreSQL schema, one .prisma file per lane (base, business, intelligence, generation, distribution)
│   └── seed.ts                 Seeds the demo dataset into PostgreSQL
├── tests/                      Node test-runner suites (small sample)
└── src/
    ├── app/
    │   ├── layout.tsx          Root layout: fonts, dark class, Toaster, TooltipProvider
    │   ├── globals.css         Tailwind v4 theme tokens (dark-first), utilities
    │   ├── page.tsx            Landing page
    │   ├── not-found.tsx
    │   ├── demo/route.ts       Sets demo cookie → HOME_PATH
    │   ├── (app)/              Product shell (sidebar + topbar) and pages
    │   │   ├── layout.tsx      Loads workspace, renders AppShell
    │   │   ├── error.tsx
    │   │   └── dashboard | analytics | ideas | trends | predict | competitors
    │   │       | calendar | generator | strategist | settings   (page.tsx + loading.tsx)
    │   └── api/
    │       ├── ai/<service>/route.ts
    │       ├── calendar/route.ts
    │       └── competitors/route.ts
    ├── components/
    │   ├── ui/                 shadcn/ui primitives (generated; edit sparingly)
    │   ├── layout/             AppShell, Sidebar, Topbar, CommandPalette
    │   ├── shared/             PageHeader, StatCard, ScoreRing, badges, EmptyState, SectionCard, PostThumb, AIMetaBadge, Logo
    │   ├── charts/             ChartTooltip, Sparkline
    │   ├── landing/            Landing page sections
    │   └── <feature>/          One folder per page (dashboard, analytics, ideas, trends, predict, competitors, calendar, generator, strategist, settings)
    ├── hooks/use-local-storage.ts
    └── lib/
        ├── types.ts            Domain types + display metadata
        ├── navigation.ts       Sidebar entries
        ├── utils.ts            cn()
        ├── api.ts              Route-handler helpers: ok/fail/parseBody/withAI
        ├── demo/               rng.ts (seeded PRNG), seed.ts (dataset), mode.ts (cookie)
        ├── data/               repository.ts, static-repository.ts, prisma-repository.ts, prisma-client.ts, index.ts
        ├── analytics/aggregate.ts   Pure analytics helpers
        ├── scoring/performance-score.ts   Explainable predictor
        └── ai/
            ├── types.ts        AIProvider interface, request/result types, default models
            ├── headers.ts      Header names (browser-safe)
            ├── config.ts       Provider resolution, key pool
            ├── client.ts       complete(), runAITask(), runAIText() with fallback
            ├── json.ts         Extract + validate JSON from model output
            ├── schemas.ts      Zod schemas for every service (browser-safe)
            ├── context.ts      WorkspaceContext loader + prompt summary (server-only)
            ├── browser.ts      callAI(), AI settings storage (client)
            ├── providers/      anthropic.ts, openai.ts, gemini.ts
            ├── services/       one file per AI service
            └── index.ts        Server-side barrel
```

## Conventions

**Server vs client**
- `page.tsx` files are async Server Components. They load data through `getRepository()` and pass plain, JSON-serialisable props to a client "view" component.
- Anything interactive, animated (Framer Motion) or chart-based (Recharts) is a `"use client"` component.
- Modules that must never reach the browser import `"server-only"` (`src/lib/data/index.ts`, `src/lib/ai/context.ts`, `src/lib/api.ts`). Client code imports schemas/types from `@/lib/ai/schemas`, `@/lib/types`, and calls AI via `@/lib/ai/browser`. Do not import `@/lib/ai` (the server barrel) from client components.

**Data flow for AI features**
1. Client calls `callAI<T>("/api/ai/<service>", body)` (adds provider headers from Settings).
2. Route handler uses `withAI(req, (ctx, overrides) => service(ctx, input, overrides))`.
3. Service builds a prompt from `summarizeContext(ctx)`, calls `runAITask({ schema, mock })`.
4. Response `{ data, meta }`; UI shows `<AIMetaBadge meta={meta} />`.

**Dates** are `YYYY-MM-DD` strings. Parse with `new Date(str + "T00:00:00Z")` and format with UTC (`fmtShort`) to avoid hydration mismatches. The demo "today" is `DEMO_TODAY`.

**Styling**
- Tailwind v4 with theme tokens defined in `globals.css` (`--primary`, `--chart-1..5`, `--success`, `--warning`, `--info`, `--surface`, …). Use semantic classes (`bg-card`, `text-muted-foreground`, `text-primary`) rather than raw colours.
- Charts reference CSS variables (`var(--chart-1)`) so they follow the theme.
- Utilities: `.text-gradient`, `.glow-primary`, `.grid-bg`, `.scrollbar-thin`, `.tabular`.
- Dark is the default (`<html class="dark">`); the light palette exists for the toggle.

**Lint rules worth knowing** (eslint-config-next 16 with React Compiler rules):
- `react-hooks/set-state-in-effect`: don't call `setState` synchronously inside `useEffect`. Derive state, use `useSyncExternalStore` (see `use-local-storage.ts`), or set state in async callbacks.
- `react-hooks/refs`: don't read `ref.current` during render.

**Validation**: every API body goes through Zod (`parseBody`). Add new schemas to `src/lib/ai/schemas.ts` when they are shared with the client, or inline in the route otherwise.

**Errors**: throw `ApiError(message, status)` in handlers for expected failures; `fail()` converts anything else to a 500 with a log line.

## Recipes

### Adding a page
1. Add the entry to `src/lib/navigation.ts` (label, href, icon, description).
2. Create `src/app/(app)/<route>/page.tsx` (server, loads data) and `loading.tsx` (skeletons).
3. Create `src/components/<route>/<route>-view.tsx` (`"use client"`) and smaller components alongside.
4. Use `PageHeader`, `SectionCard`, `StatCard`, badges and `EmptyState` from `src/components/shared` for consistency.

### Adding an AI service
1. Define input/output Zod schemas in `src/lib/ai/schemas.ts` and export the inferred types.
2. Create `src/lib/ai/services/<name>.ts`:
   ```ts
   export async function myService(ctx: WorkspaceContext, input: MyInput, overrides?: AIRequestOverrides) {
     return runAITask<MyOutput>({
       task: "myService", schema: myOutputSchema, overrides, temperature: 0.6,
       messages: [{ role: "system", content: systemPersona(ctx.workspace) }, { role: "user", content: `… ${summarizeContext(ctx)}` }],
       mock: () => ({ /* deterministic result derived from ctx */ }),
     });
   }
   ```
   The `mock` must always return schema-valid data — it is the offline product experience, not just a stub.
3. Export it from `src/lib/ai/index.ts`.
4. Add `src/app/api/ai/<name>/route.ts` using `withAI` + `parseBody`.
5. Add a test in `tests/ai-services.test.ts` (run in mock mode with `{ provider: "mock" }`).

### Adding an AI provider
1. Create `src/lib/ai/providers/<vendor>.ts` implementing `AIProvider` (`name`, `complete(req, cfg)`), throwing `AIProviderError(message, name, status, retryable)` on HTTP errors.
2. Add the name to `AIProviderName` / `AI_PROVIDER_NAMES` and a default model in `DEFAULT_MODELS` (`types.ts`).
3. Register it in `REGISTRY` in `client.ts`; add env key/base-url lookups in `config.ts` (`envKeyFor`, `envBaseUrlFor`, `autoDetectProvider`).
4. Add the option to the Settings provider select (`src/components/settings/ai-provider-settings.tsx`) and `BrowserAISettings["provider"]` in `browser.ts`.

### Connecting a real data source
1. Implement ingestion that writes `Post`, `DailyMetric`, `Competitor`/`CompetitorPost` and `Trend` rows (see [DATA_SOURCES.md](../research/DATA_SOURCES.md) for the platform APIs and field mappings).
2. Nothing in the UI or AI layer needs to change: they read through `Repository`.
3. Replace `synthesiseCompetitor()` in `src/app/api/competitors/route.ts` with a lookup against the platform API.

### Changing the prediction weights
Edit `WEIGHTS` in `src/lib/scoring/performance-score.ts` (must sum to 1) and adjust factor logic. `tests/scoring.test.ts` asserts the invariants. Keep every factor's `explanation` and `suggestion` — explainability is a product requirement.

### Editing the demo dataset
Change the templates/definitions in `src/lib/demo/seed.ts`. Keep the generator deterministic (only use the seeded `createRng`). Run `npm run test` to confirm the invariants and `npm run db:seed` if you use PostgreSQL.

### Adding a shadcn/ui component
```bash
npx shadcn@latest add <component>
```
Components land in `src/components/ui`. The project uses the radix base and nova preset (`components.json`).

## Quality gates

```bash
npm run check      # typecheck + lint + tests — must pass before sharing changes
npm run build      # catches server/client boundary and route-type problems
```

See [TESTING.md](TESTING.md) for what each suite covers.
