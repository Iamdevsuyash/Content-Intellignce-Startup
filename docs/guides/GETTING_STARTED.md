# Getting started

This guide takes a new machine from zero to a running Sitare instance.

## 1. Prerequisites

| Requirement | Notes |
|---|---|
| Node.js **20.9 or newer** | Developed and verified on Node 24. Check with `node -v`. |
| npm 10+ | Ships with Node. `pnpm`/`yarn` also work but the lockfile is npm's. |
| Git (optional) | Only needed to clone/commit. |
| PostgreSQL 14+ (optional) | Only if you want persistence. Demo Mode needs no database. |
| A Supabase project (optional) | Needed to sign up, onboard a business and create posts. Demo Mode is read-only without it. |
| An LLM API key (optional) | Claude (Anthropic), OpenAI or Gemini. Without one, AI features use an offline deterministic engine. |
| Cloudflare account (optional) | Workers AI free tier for real pictures (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`). Without it a placeholder gradient is used. |
| ffmpeg (optional) | Renders short videos locally (`ffmpeg -version`). Without it, or Shotstack, the *Short video* option is disabled. |

Works on Windows, macOS and Linux. On Windows the npm scripts run fine from PowerShell, cmd or Git Bash.

## 2. Install

```bash
git clone <repo-url> sitare      # or unzip the archive
cd sitare
npm install
```

`npm install` also runs `prisma generate` automatically via Prisma's postinstall hook, so the typed database client exists even if you never use a database.

## 3. Run in Demo Mode

```bash
npm run dev
```

Open http://localhost:3000. Click **Try Demo**; it lands on the AI Generator (`/generator`). The demo workspace is *SmileCare Dental Clinic, Varanasi* with six months of data. `main` ships Business Profile, Brand Assets, Content Ideas, the Generator and the Video Studio; the other modules are off, either flagged on `main` or on `feature/*` branches ([MVP_SCOPE.md](../MVP_SCOPE.md)).

What "Demo Mode" means:

- Data comes from an in-memory, deterministic dataset (`src/lib/demo/seed.ts`). It is identical on every machine and every reload.
- The demo is read-only: you can browse ideas, assets and example posts, but creating posts, uploading assets and editing the brand profile need sign-in (step 5).
- Changes you make (AI settings, and on the `feature/*` branches calendar items, competitors and chat history) are kept in the server's memory for the life of the process and mirrored to your browser's `localStorage`, so they survive a page reload but not a server restart. *Settings → Data → Reset local data* clears them.
- AI features run through the offline mock unless you configure a key. Every AI result shows a small badge saying **Offline AI (mock)** or **Claude / OpenAI / Gemini · model**.

## 4. Add an AI provider (optional, 1 minute)

Choose one of the two ways.

**A. In the app (recommended for trying things out, supports live key rotation)**

1. Open **Settings → AI Provider** (http://localhost:3000/settings#ai).
2. Pick a provider: *Claude (Anthropic)*, *OpenAI* or *Gemini*.
3. Optionally set a model (defaults: `claude-sonnet-5`, `gpt-5`, `gemini-3.8-flash`). On Gemini's free tier, add keys from several Google Cloud projects (`GEMINI_API_KEY=k1,k2,k3`); calls rotate across them within each model's limits (see CONFIGURATION.md → *Rate limits and key rotation*).
4. Paste one or more API keys, comma-separated. Multiple keys are rotated automatically.
5. Click **Save**, then **Test connection**.

Keys saved here live in your browser only and are sent with each AI request as headers. They are never written to disk on the server.

**B. In `.env` (recommended for a shared deployment)**

```bash
cp .env.example .env
```

Then set, for example:

```
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
```

or simply set one of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` and the provider is auto-detected. Restart `npm run dev` after editing `.env`. All variables are documented in [CONFIGURATION.md](CONFIGURATION.md).

## 5. Sign in and create posts (Supabase + PostgreSQL)

1. Create a Supabase project (free tier is enough). From its settings copy the database connection strings and the API keys into `.env`:

```
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres"
NEXT_PUBLIC_SUPABASE_URL="https://[ref].supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="..."
SUPABASE_SERVICE_ROLE_KEY="..."
```

2. Apply the migrations and load the demo data:

```bash
npm run db:deploy
npm run db:seed
```

   (`db:migrate` needs a shadow database, which fails on Supabase because the RLS migration references the `auth` schema; a plain local PostgreSQL works with `db:push` but has no sign-in.)

3. Restart the dev server, open **Sign in → Create account**, then complete onboarding (business, audience, brand). Upload your logo and photos in **Brand Assets** and create a post in the **Generator**.
4. For real pictures add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`; for videos install ffmpeg (or set `VIDEO_RENDERER=shotstack`). A Gemini key also turns on the voiceover.

`npm run db:studio` opens Prisma Studio to browse the data.

If the database cannot be reached the app logs a warning and falls back to Demo Mode automatically. Set `SITARE_FORCE_STATIC=true` to ignore `DATABASE_URL` on purpose.

## 6. Verify your setup

```bash
npm run check     # typecheck + lint + 491 tests (video render tests need ffmpeg)
npm run build     # production build
npm start         # serve the build on :3000
```

## 7. Where to go next

- Learn the product: [USER_GUIDE.md](USER_GUIDE.md)
- Understand the code: [ARCHITECTURE.md](../reference/ARCHITECTURE.md), [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)
- Deploy it: [DEPLOYMENT.md](DEPLOYMENT.md)

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Port 3000 is in use` | `npm run dev -- -p 3001` |
| AI badge always says *Offline AI (mock)* | No key configured, or the key failed. Use *Settings → Test connection* to see the provider's error. |
| `DATABASE_URL set but Prisma unavailable` in the terminal | Wrong credentials/host, or tables missing. Run `npm run db:push`. The app keeps working in Demo Mode. |
| Prisma errors after pulling changes | `npm run db:generate` |
| Charts look wrong after editing the seed | The seed is deterministic; run `npm run test` to validate the dataset invariants. |
| Hydration warning mentioning dates | Always format dates with UTC (`fmtShort` in `src/lib/analytics/aggregate.ts`) so server and client agree. |
