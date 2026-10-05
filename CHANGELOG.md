# Changelog

## 0.3.0 — 2026-10-05

- **Branded post generation, end to end:** `next/og` composer with three brand templates and brand fonts, deterministic + LLM quality check that routes failures back to the right stage, persisted generation jobs with regenerate-from-stage versions, `/api/generations`, and the Generator → Branded post tab.
- **Business Co-worker** (`/coworker`): built on registration — trends in the business's field, pre-packed products to stock, competitive moves, weekly plan, post and tip ideas; chat with cited web sources. Curated playbooks for ten industries; Tavily/Brave web search behind an abstraction.
- **Customers / Patients** (`/customers`): consented customer list, AI-drafted tips, reminders, notes and structured prescriptions, broadcast, assistant settings; private portal `/c/<token>` with a grounded assistant that restates prescriptions, never changes them, and escalates emergencies.
- Migration `20261005180000_add_coworker_and_customers` (with RLS). 90 tests.

## 0.1.0 — 2026-09-04

Initial MVP.

- Landing page with dashboard preview and Demo Mode entry.
- Product shell: collapsible sidebar, top bar, command palette, demo badge.
- Pages: Overview, Analytics, Content Ideas, Trends, Predict Performance, Competitors, Content Calendar, AI Generator, AI Strategist, Settings.
- Deterministic demo dataset: SmileCare Dental Clinic (Varanasi) — 50 posts, 183 days of metrics, 12 trends, 5 competitors, calendar.
- Explainable performance predictor (7 factors, 0–100).
- Provider-agnostic AI layer (Claude / OpenAI / Gemini / offline mock), per-request overrides, key pooling and rotation, Zod-validated outputs, nine AI services.
- PostgreSQL schema (Prisma 7) with seed and repository abstraction.
- HTTP API for AI services, calendar and competitors.
- Verification: typecheck, lint, 27 unit tests, production build, runtime smoke test.
- Documentation set under `docs/`.
