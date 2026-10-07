# Sitare — Content Intelligence

> **Know What Content Will Work Before You Post.**

Sitare is an AI-powered content intelligence platform for businesses, clinics, doctors and personal brands. It answers six questions about social media:

1. What should I post?
2. What topics are trending in my industry?
3. Will this content perform?
4. Why is my content not growing?
5. What are competitors doing?
6. What should my content strategy be?

It combines **social media analytics**, a **trend intelligence engine**, an **explainable performance predictor**, **competitor intelligence**, an **AI content generator**, a **drag-and-drop content calendar** with 30-day strategy generation, and a conversational **AI Strategist**.

This repository contains an investor-demo-ready MVP. It runs completely offline in **Demo Mode** (no database, no API keys) with a realistic seeded workspace: *SmileCare Dental Clinic, Varanasi*.

---

## Quick start

```bash
# Requirements: Node.js 20.9+ (tested on Node 24) and npm
npm install
npm run dev
```

Open http://localhost:3000 and click **Try Demo**. That's it — every page and every AI feature works without configuration.

To use a real LLM, open **Settings → AI Provider** in the app and paste a Claude, OpenAI or Gemini key (or set it in `.env`, see [Configuration](docs/CONFIGURATION.md)). To use PostgreSQL, set `DATABASE_URL` and run `npm run db:push && npm run db:seed`.

---

## Documentation

| Document | Read it when you want to… |
|---|---|
| [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md) | Install, run, and configure the project on a new machine |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Use the product — a walkthrough of every page |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | Understand every environment variable, the AI provider system and key rotation |
| [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md) | See what ships on `main` and how to merge optional modules back from their `feature/*` branches |
| [docs/FEATURES.md](docs/FEATURES.md) | See a route-by-route feature reference |
| [docs/API.md](docs/API.md) | Call the HTTP API (all routes with request/response examples) |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Understand the domain types, Prisma schema and demo dataset |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Understand the layers, request flow and design decisions |
| [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) | Extend the codebase — add a page, an AI service, a provider, a data source |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Learn which platform APIs can feed Sitare and the ingestion roadmap |
| [docs/TESTING.md](docs/TESTING.md) | Run the checks and see what has been verified |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deploy to Vercel, Docker or a plain Node host |
| [docs/LIMITATIONS_AND_ROADMAP.md](docs/LIMITATIONS_AND_ROADMAP.md) | Know what is mocked, what is real, and what comes next |
| [docs/BUILD_LOG.md](docs/BUILD_LOG.md) | See how the MVP was built, step by step |
| [Details.txt](Details.txt) | Read the original product specification |

---

## What's inside

| Area | Highlights |
|---|---|
| **Landing page** | Premium dark SaaS page with hero, features, how it works, industries, live dashboard preview, Try Demo |
| **Overview** | Total reach, engagement rate, follower growth, content performance score, growth charts, best posts, AI insights & recommended actions |
| **Analytics** | All posts with reach/likes/comments/shares/saves/score, filters, search, sorting, charts, per-post AI analysis |
| **Content Ideas** | Trend-backed and AI-recommended ideas ranked by predicted score |
| **Trends** | 12 trends with Trend Score, Growth Rate, Competition, Industry Relevance, Opportunity Score and labels (Rising / Growing / Exploding / Early Opportunity), opportunity map, AI ideas per trend |
| **Predict Performance** | Explainable 0–100 score from seven factors, expected reach/engagement/virality, AI improvements |
| **Competitors** | Add/remove competitors, comparison charts, drill-downs, AI content gap analysis |
| **Content Calendar** | Month/week views, drag & drop, Idea → Draft → Ready → Scheduled → Published, AI 30-day strategy |
| **AI Generator** | Branded image posts and 15–30 s short videos (script → storyboard → photos → pictures → composition → quality check); hook, reel script, scene breakdown, caption, hashtags, CTA; content optimizer |
| **AI Strategist** | Chat assistant grounded in the workspace's real numbers |
| **Settings** | Workspace, AI provider/model/key rotation, data reset, theme |

## Tech stack

Next.js 16 (App Router, React 19) · TypeScript · Tailwind CSS v4 · shadcn/ui · Framer Motion · Recharts · PostgreSQL + Prisma 7 · Zod · provider-agnostic AI layer (Claude / OpenAI / Gemini / offline mock).

## AI is not tied to a single vendor

The provider, model and API key are resolved **per request** from (1) the Settings page, (2) environment variables, (3) an offline deterministic mock. Keys can be rotated live, multiple keys can be pooled, and every AI response reports which provider produced it. Details in [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run check` | Typecheck + lint + tests |
| `npm run typecheck`, `npm run lint`, `npm run test` | Individual checks |
| `npm run db:push` / `db:migrate` / `db:seed` / `db:studio` / `db:generate` | Prisma / PostgreSQL |

## Project structure (short)

```
src/app            Routes: landing, /demo, (app)/* product pages, api/*
src/components     ui (shadcn), layout, shared, charts, and one folder per feature
src/lib            types, demo data, data repositories, analytics, scoring, ai
prisma             Schema + seed
tests              Small-sample unit tests (Node test runner)
docs               Documentation
```

Full tree and conventions: [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md).

## Status

MVP, verified with typecheck, lint, 27 unit tests, a production build and a runtime smoke test of every route ([docs/TESTING.md](docs/TESTING.md)). Not yet connected to live social platform APIs; see [docs/LIMITATIONS_AND_ROADMAP.md](docs/LIMITATIONS_AND_ROADMAP.md).

## License

No license file has been added yet. Add one before distributing the code publicly.
