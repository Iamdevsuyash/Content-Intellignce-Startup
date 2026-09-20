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
4. If you use a database, run `npm run db:migrate` (or `db:push`) and `npm run db:seed` once against it from your machine or a CI step. Prisma's driver adapter (`pg`) works in Vercel's Node runtime; do not switch API routes to the Edge runtime.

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

The app checks the database on the first request. If it is unreachable it logs a warning and serves Demo Mode, which is convenient for previews but may hide misconfiguration; watch the logs on first deploy.

## Operational notes

- **Statelessness**: the AI key pool and Demo Mode mutations live in process memory. With multiple instances, use PostgreSQL for data (already supported) and consider a shared store for key cooldowns if you rely on rotation under heavy rate limiting.
- **Secrets**: keys entered in *Settings* are stored in the visitor's browser and forwarded per request. For a multi-user product, replace this with server-side per-workspace secrets before launch.
- **Authentication**: none in the MVP. Put the deployment behind an identity-aware proxy or add auth (see roadmap) before exposing real customer data.
- **Telemetry**: Next.js collects anonymous build telemetry by default; `npx next telemetry disable` to opt out.
- **Health check**: `GET /api/ai/config` returns 200 with the active configuration and is cheap to poll.
