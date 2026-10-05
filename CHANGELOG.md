# Changelog

## 0.4.0 — 2026-10-06

- **Plans and segments:** Starter / Growth / Pro for clinics and businesses from one feature registry (`src/lib/plans.ts`), enforced in navigation, pages and APIs; `/plan` to compare and switch.
- **Stock & Margins** (Pharmacy Stock for clinics): true margin per wholesaler after schemes, discounts and credit; best supplier and monthly saving; Star / Keep / Low margin / Slow mover verdicts; reorder and expiry alerts; WhatsApp orders.
- **Appointments:** day list, one-tap WhatsApp reminders, no-show rate, follow-ups due.
- Demo mode: calendar, competitors and asset upload now work for demo visitors; fixed route handlers and pages using separate in-memory datasets.
- Sales docs: `docs/sales/CLINICS.md`, `docs/sales/BUSINESSES.md`. End-to-end demo check: `scripts/smoke-demo.mjs` (62 checks). 101 unit tests.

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
