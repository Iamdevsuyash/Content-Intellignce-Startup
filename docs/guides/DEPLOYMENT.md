# Deployment

Sitare is a standard Next.js 16 application. Any host that runs Node.js 20.9+ works.

## Environment

Set the variables from [CONFIGURATION.md](CONFIGURATION.md). Minimum for a demo deployment: none. Recommended for a real deployment:

```
DATABASE_URL=postgresql://…
AI_PROVIDER=anthropic            # or openai / gemini
ANTHROPIC_API_KEY=…              # or the matching provider key(s), comma-separated for rotation
AI_FALLBACK_TO_MOCK=false        # surface provider outages instead of silent mock output
```

## Vercel

1. Import the repository. Framework preset: Next.js (auto-detected).
2. Add the environment variables in *Project → Settings → Environment Variables*.
3. Build command `npm run build` (default). No special output settings.
4. If you use a database, run `npm run db:deploy` (applies pending migrations; `db:migrate` needs a shadow database, which fails on Supabase because the RLS migration references the `auth` schema) and `npm run db:seed` once against it from your machine or a CI step. Prisma's driver adapter (`pg`) works in Vercel's Node runtime; do not switch API routes to the Edge runtime.
   **Order on every release: migrations first, then code.** Check with `npx prisma migrate status` (read-only), run `npm run db:deploy`, then deploy. Code that reads a new column fails until its migration is applied; the migrations only add tables and columns, so the previous code keeps working on the migrated database and a code rollback needs no database change.
5. Short videos: Vercel functions have no system ffmpeg, so the app ships the static build from `ffmpeg-static` (`next.config.ts` traces it into the generation and editor-render routes; nothing to configure). For a free setup on the Hobby plan: keep `VIDEO_CLIP_PROVIDER` and the music key unset (both cost money), set `VIDEO_DAILY_LIMIT` (about 5), `VIDEO_VOICEOVER_DAILY_LIMIT` (about 2) and `GENERATION_BUDGET_MS` stays at its 270 s default, and use Supabase storage (a function's disk is not kept). A video takes about 1-3 minutes inside the routes' `maxDuration` of 300 s; check the first real one in the function logs. Hobby is for non-commercial use under Vercel's terms. Alternatively `VIDEO_RENDERER=shotstack` with `SHOTSTACK_API_KEY` (`SHOTSTACK_ENV=v1` for unwatermarked output). Without any renderer the *Short video* option is disabled and image posts work as before.
6. Trend fetcher: `vercel.json` schedules `/api/cron/trends/fetch` hourly and `/api/cron/trends/match` every 6 hours. Set `CRON_SECRET` (and optionally `CALENDARIFIC_API_KEY`) in the project. The Hobby plan runs cron jobs at most once a day, so on Hobby change both schedules to daily (e.g. `0 3 * * *` and `30 3 * * *`) or trigger the routes from Supabase `pg_cron` + `pg_net` instead. `vercel.json` ships daily schedules because the Hobby (free) plan allows nothing more frequent and rejects the deploy otherwise; on Pro, tighten them (trends fetch `0 * * * *`, match `15 */6 * * *`, insights `30 */6 * * *`, WhatsApp `* * * * *`). On Hobby, scheduled WhatsApp campaigns start at most once a day; open campaigns still progress while their results dialog is open. The match route sets `maxDuration = 300` because it makes one LLM call per workspace.

### Deploy from GitHub (CD)

Every merge to `main` deploys to production from GitHub: `.github/workflows/deploy.yml` runs after the CI workflow passes on `main`, then uploads that commit with the Vercel CLI and the project token; Vercel builds it with the project's own environment variables (a build on the GitHub runner would not see Sensitive variables such as `DATABASE_URL`, which `vercel pull` cannot download). Vercel's own Git integration blocks Git-triggered deploys whose commit author is not a member of the Vercel team (`Deployment was blocked`, e.g. a squash-merged PR by a collaborator). A CLI deploy with the project token does not depend on the commit author, so any collaborator's merge goes live. A failed CI run deploys nothing. Run it by hand from *Actions → Deploy → Run workflow*.

One-time setup, by the Vercel team owner:

1. Create a token at vercel.com/account/tokens.
2. Get the IDs: run `npx vercel link` in a checkout, then read `orgId` and `projectId` from `.vercel/project.json`.
3. Add three repository secrets (*Settings → Secrets and variables → Actions*): `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
4. Run the Deploy workflow once by hand and check that the deployment completes.
5. Only then stop the duplicate Git-triggered production deploys by adding to `vercel.json`:
   ```json
   "git": { "deploymentEnabled": { "main": false } }
   ```
   Pull-request preview deployments stay with Vercel's integration (and stay blocked for non-members; that is only the preview).

Migrations are not part of this workflow: apply them first as described above, then merge.

## Docker

```dockerfile
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
CMD ["npm", "start"]
```

Build and run:

```bash
docker build -t sitare .
docker run -p 3000:3000 --env-file .env sitare
```

For a smaller image enable `output: "standalone"` in `next.config.ts` and copy `.next/standalone` + `.next/static` + `public` instead.

## Plain Node / VM

```bash
npm ci
npm run build
PORT=3000 npm start
```

Run behind a process manager (pm2, systemd) and a reverse proxy (nginx, Caddy) with TLS.

## Database provisioning

```bash
export DATABASE_URL=postgresql://…
npm run db:migrate       # creates prisma/migrations on first run; use db:push for throwaway envs
npm run db:seed          # optional: demo workspace
```

The app checks the database on the first request. In development an unreachable database logs a warning and serves Demo Mode. In production the request fails with "The database is unavailable" and the next request tries again, so signed-in businesses never see demo data or write only to memory. Without `DATABASE_URL` the app still runs on Demo Mode.

## Operational notes

- **Statelessness**: the AI key pool and Demo Mode mutations live in process memory. With multiple instances, use PostgreSQL for data (already supported) and consider a shared store for key cooldowns if you rely on rotation under heavy rate limiting.
- **Secrets**: set `AI_SECRETS_KEY` (`openssl rand -base64 32`) and apply the `20261014100000_add_workspace_ai_secrets` migration so Owners can store AI keys per workspace (*Settings → AI provider → Workspace keys*): encrypted at rest, never returned to the browser. Keys entered in the browser section are only for demo and development.
- **Authentication**: Supabase Auth with workspace roles and row-level security. Set the Supabase project's Site URL to the deployment so confirmation emails link back to it. Use workspace keys (server-side) or environment variables for AI keys in production, not the browser section.
- **Telemetry**: Next.js collects anonymous build telemetry by default; `npx next telemetry disable` to opt out.
- **Trend fetcher**: each run logs a `[sitare/trends]` line with per-source status (`ok`, `skipped`, `rate_limited`, `error`). The Google Trends RSS feed is undocumented and can change without notice; GDELT rate-limits by IP (one request per 5 s) and shared serverless IPs can hit it — a rate-limited source is skipped for that run and retried next time. Elsewhere (Docker, VM), call the two routes from any scheduler with the bearer token.
- **Health check**: `GET /api/ai/config` returns 200 with the active configuration and is cheap to poll.
- **Video rendering**: on Docker or a VM install ffmpeg (`apt-get install ffmpeg`; the default renderer). A render uses about one CPU core for roughly the video's length and ~0.6 GB of memory; three concurrent jobs per workspace are allowed.
