# Sitare: MVP feature documentation

Status values (from the brief): **Live** works end to end with no manual steps. **Partial** works with known gaps.
**Manual** means the team does it by hand behind the scenes. **Planned** is not built yet.

> Statuses below come from `docs/reference/LIMITATIONS.md` and `docs/MVP_SCOPE.md`. Before submitting, confirm each
> against the **deployed** build and fill the `[FILL]` columns from the feedback log. Every feature shown in the
> demo must appear in this table.

## 1. Summary

Sitare is for owners of small clinics and local shops who have no time or design skill for social media. They
enter their business and brand once, upload real photos, and Sitare suggests what to post now (using local and
seasonal trends), writes the copy, and produces a finished branded image post or a 15 to 30 second video with
their logo, colours and contact details. It then helps them bring customers back with assisted WhatsApp
follow-ups. A business would pay because it replaces a freelancer or an unused social account, and a missed
follow-up is a lost patient. `[FILL: one number from a partner, e.g. posts per week or hours saved]`

## 2. Feature table

| Feature | What it does for the user | Used by | Status | Requested by |
|---|---|---|---|---|
| Business profile and onboarding (English, Hindi) | Five-step setup of business, services, contact, doctors and colours; the AI uses it in everything it writes | `[FILL]` | Live (Hindi text unreviewed by a native speaker) | `[FILL]` |
| Brand assets | Upload logo and photos; the generator prefers the business's real photos over generated ones | `[FILL]` | Live | `[FILL]` |
| Content Ideas with live local trends | Ranked ideas matched to the business and its city from Google Trends, news and the festival calendar; one tap to make a post | `[FILL]` | Live (daily refresh) | `[FILL]` |
| Create Post (image) | Topic to branded 1080x1350 post: script, picture choice or generation, composition, quality check | `[FILL]` | Live (daily free-tier AI quota applies) | `[FILL]` |
| Versions and regeneration | Change the words, pick another photo, or redraw, without losing the earlier version | `[FILL]` | Live | `[FILL]` |
| Quality check | Checks copy, spelling, readability, call to action and pictures; sends failures back to the stage at fault | `[FILL]` | Live | `[FILL]` |
| Clinic advertising-rule warnings | Flags risky wording (NMC 2026 notice) and adds a doctor facts strip | `[FILL]` | Partial (a warning heuristic, misses wording, not legal advice) | `[FILL]` |
| Create Post (short video) | 15 to 30 s vertical video with motion, text, subtitles, closing brand card, voiceover | `[FILL]` | Not working on the `main` deployment until PR #22 (ffmpeg and render worker) merges; then Partial (Vercel timing not verified; narration limited per day) | `[FILL]` |
| Video Studio | Cut and trim the owner's own footage, add hook and follow-up cards, export MP4 | `[FILL]` | Partial (preview is silent and approximates transitions) | `[FILL]` |
| Customer Follow-ups (assisted) | Daily list of who to message (reminder, follow-up, check-in), message in English or Hindi, opens WhatsApp prefilled | `[FILL]` | Partial (the owner taps send; the API path has never run live) | `[FILL]` |
| WhatsApp Campaigns | Bulk, consent-gated sends through the Meta Cloud API | None | Partial (only run against an offline mock; never live Meta) | `[FILL]` |
| Publish to Instagram or YouTube | Post or schedule from the app | None | Planned (built behind a flag, never run against a real account) | `[FILL]` |
| Billing and plans | Pay for a plan in the app | None | Planned (no payment integration) | `[FILL]` |

## 3. Architecture

- **Stack:** Next.js 16 (App Router), TypeScript, Tailwind and shadcn/ui, Prisma on PostgreSQL, Zod validation.
- **Hosting:** Vercel (`[FILL: plan]`); Vercel Cron for the trend fetcher; video rendering by ffmpeg: **as of 13 Nov 2026 `main` has no ffmpeg at all** (the bundled `ffmpeg-static` build and the Cloud Run render worker are on PR #22, not merged), so the deployed site cannot render a video until that merges and, if the worker is used, `RENDER_WORKER_URL` and `RENDER_WORKER_TOKEN` are set on Vercel. Check `/api/video/status` on the live site before the demo.
- **Database and storage:** Supabase PostgreSQL with row-level security per workspace; Supabase Storage for private brand assets and renders.
- **Auth:** Supabase email and password; workspaces with Owner, Member and Viewer roles.
- **AI:** the browser never calls a provider. Browser, then the Sitare API, then the generation orchestrator, then a provider-agnostic layer (LLM: Claude, OpenAI, Gemini; pictures: Cloudflare FLUX or Gemini; speech: Gemini TTS) with key rotation and a model chain.
- **Outside services:** Google Trends RSS, GDELT, Calendarific (trends); Gemini or Claude for scripts, ideas and quality review, Cloudflare FLUX for images, Gemini text-to-speech for voiceover, a vision model for picture checks (per the team guide; `[FILL: confirm which keys are set in Vercel]`); wa.me links for follow-ups.
- Diagram: see the request-flow diagram in `docs/reference/ARCHITECTURE.md`.

## 4. Known limitations

From `docs/reference/LIMITATIONS.md` (keep this list honest and short for the reviewer):

- Free-tier AI quotas cap daily posts, videos and narration; steady use needs a paid key.
- Videos take about 1 to 3 minutes and need a server renderer; bundled ffmpeg on Vercel Hobby has not been timed on a real deployment.
- No job queue: a stalled generation is marked failed after 10 minutes.
- WhatsApp Campaigns and API-sent Follow-ups have not run against a live WhatsApp Business account.
- Publishing and performance read-back are built but off and unproven live.
- Hindi interface text and Hindi on posts need native-speaker review; part of Settings is English only.
- No payments, so pricing is list prices only.
- `[FILL: bugs found by the outside tester]`
