# Getting started

This guide takes a new machine from zero to a running Sitare instance.

## 1. Prerequisites

| Requirement | Notes |
|---|---|
| Node.js **20.9 or newer** | Developed and verified on Node 24. Check with `node -v`. |
| npm 10+ | Ships with Node. `pnpm`/`yarn` also work but the lockfile is npm's. |
| Git (optional) | Only needed to clone/commit. |
| PostgreSQL 14+ (optional) | Only if you want persistence. Demo Mode needs no database. |
| An LLM API key (optional) | Claude (Anthropic), OpenAI or Gemini. Without one, AI features use an offline deterministic engine. |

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

Open http://localhost:3000. Click **Try Demo** (or go straight to http://localhost:3000/dashboard). The demo workspace is *SmileCare Dental Clinic, Varanasi* with six months of data.

What "Demo Mode" means:

- Data comes from an in-memory, deterministic dataset (`src/lib/demo/seed.ts`). It is identical on every machine and every reload.
- Changes you make (calendar items, added competitors, chat history, AI settings) are kept in the server's memory for the life of the process and mirrored to your browser's `localStorage`, so they survive a page reload but not a server restart. *Settings → Data → Reset local data* clears them.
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

## 5. Use PostgreSQL (optional)

1. Create a database, e.g. `createdb sitare`.
2. In `.env`: `DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/sitare"`.
3. Create the tables and load the demo data:

```bash
npm run db:push
npm run db:seed
```

4. Restart the dev server. The app detects the database on first request and uses it; calendar and competitor changes now persist. `npm run db:studio` opens Prisma Studio to browse the data.

If the database cannot be reached the app logs a warning and falls back to Demo Mode automatically. Set `SITARE_FORCE_STATIC=true` to ignore `DATABASE_URL` on purpose.

## 6. Verify your setup

```bash
npm run check     # typecheck + lint + 27 unit tests
npm run build     # production build
npm start         # serve the build on :3000
```

## 7. Where to go next

- Learn the product: [USER_GUIDE.md](USER_GUIDE.md)
- Understand the code: [ARCHITECTURE.md](ARCHITECTURE.md), [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)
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
