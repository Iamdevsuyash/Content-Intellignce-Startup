# Changelog

## Unreleased

- **WhatsApp marketing campaigns** (flag `whatsappMarketing`, branch `feature/whatsapp-marketing`): connect a WhatsApp Business Account through the Meta Cloud API, sync approved templates, manage contacts with recorded consent and opt-out, build, preview, schedule and send campaigns through a batched, retry-safe queue, and see delivery results from signed Meta webhooks. Multi-tenant, no plan quotas, offline `mock` mode for development. Never run against live Meta; see docs/WHATSAPP_MARKETING.md.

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
