# Sitare: MVP feature documentation

Status values (from the brief): **Live** works end to end with no manual steps. **Partial** works with known gaps.
**Manual** means the team does it by hand behind the scenes. **Planned** is not built yet.

> Statuses below come from `docs/reference/LIMITATIONS.md` and `docs/MVP_SCOPE.md`. Before submitting, confirm each
> against the **deployed** build. "Used by" is from our own database counts (12 Nov 2026) and the team's account of the visits; "Not tracked" means the app does not record it, so the team should confirm with the partner. Every feature shown in the
> demo must appear in this table.

## 1. Summary

Sitare is for owners of small clinics and local shops who have no time or design skill for social media. They
enter their business and brand once, upload real photos, and Sitare suggests what to post now (using local and
seasonal trends), writes the copy, and produces a finished branded image post or a 15 to 30 second video with
their logo, colours and contact details. It then helps them bring customers back with assisted WhatsApp
follow-ups. A business would pay because it replaces a freelancer or an unused social account, and a missed
follow-up is a lost patient. The evidence so far: Umang Derma's workspace holds 12 posts and 8 follow-ups opened (read-only count on 12 Nov 2026; the account is run by the team on the clinic's behalf, see `03_Design_Partners.md`), and Eye1Opticians agreed to pay ₹999 a month. Refresh the counts from `/usage` on the day you submit.

## 2. Feature table

| Feature | What it does for the user | Used by | Status | Requested by |
|---|---|---|---|---|
| Business profile and onboarding (English, Hindi) | Five-step setup of business, services, contact, doctors and colours; the AI uses it in everything it writes | Umang Derma (set up by the team on its behalf); Eye1Opticians (workspace created 13 Nov 2026) | Live (Hindi text unreviewed by a native speaker) | No request logged |
| Brand assets | Upload logo and photos; the generator prefers the business's real photos over generated ones | Umang Derma: 3 photos uploaded (12 Nov count) | Live | No request logged |
| Content Ideas with live local trends | Ranked ideas matched to the business and its city from Google Trends, news and the festival calendar; one tap to make a post | Not tracked (ideas are not counted in `/usage`) | Live (daily refresh) | Eye One Optician (23 Oct): trends in Hinglish, not English; shipped 12 Nov 2026 (PR #28) |
| Create Post (image) | Topic to branded 1080x1350 post: script, picture choice or generation, composition, quality check | Umang Derma: 12 posts (12 Nov count; team-run) | Live (daily free-tier AI quota applies) | Umang Derma (20 Oct): a side-by-side preview while a post is generated, because the wait loses attention; in progress |
| Versions and regeneration | Change the words, pick another photo, or redraw, without losing the earlier version | Umang Derma: 5 new versions (12 Nov count) | Live | No request logged |
| Quality check | Checks copy, spelling, readability, call to action and pictures; sends failures back to the stage at fault | Runs automatically on every post, so on Umang Derma's 12 | Live | No request logged |
| Clinic advertising-rule warnings | Flags risky wording (NMC 2026 notice) and adds a doctor facts strip | Applies automatically to clinic workspaces such as Umang Derma; not tracked whether the owner read them | Partial (a warning heuristic, misses wording, not legal advice) | No request logged |
| Create Post (short video) | 15 to 30 s vertical video with motion, text, subtitles, closing brand card, voiceover | Not tracked (videos are not counted in `/usage`; confirm with the team) | Partial (renders via Shotstack or a host ffmpeg; Vercel timing not verified; narration limited per day; `[FILL: confirm on the live site]`) | No request logged |
| Video Studio | Cut and trim the owner's own footage, add hook and follow-up cards, export MP4 | Not tracked (confirm with the team) | Partial (preview is silent and approximates transitions) | Umang Derma (20 Oct) wants to record her own face from our script, which is the own-footage path; partly covered |
| Customer Follow-ups (assisted) | Daily list of who to message (reminder, follow-up, check-in), message in English or Hindi, opens WhatsApp prefilled | Umang Derma: 2 contacts, 8 follow-ups opened (12 Nov count; the owner opening the WhatsApp link, not confirmed delivery) | Partial (the owner taps send; the API path has never run live) | No request logged |
| WhatsApp Campaigns | Bulk, consent-gated sends through the Meta Cloud API | None | Partial (only run against an offline mock; never live Meta) | No request logged |
| Publish to Instagram or YouTube | Post or schedule from the app | None | Planned (built behind a flag, never run against a real account) | Umang Derma (20 Oct): a fully automated system that posts to her social accounts and manages Meta Business Suite; not built beyond a flagged, unproven publisher |
| Billing and plans | Pay for a plan in the app | None | Planned (no payment integration) | No request logged (Eye1Opticians agreed to pay ₹999 a month, collected by hand) |

## 3. Architecture

- **Stack:** Next.js 16 (App Router), TypeScript, Tailwind and shadcn/ui, Prisma on PostgreSQL, Zod validation.
- **Hosting:** Vercel (`[FILL: plan]`); Vercel Cron for the trend fetcher; video rendering: `main` has no bundled ffmpeg (the `ffmpeg-static` build and the Cloud Run worker are on PR #22, not merged), so on Vercel it renders through Shotstack when `SHOTSTACK_API_KEY` is set (`SHOTSTACK_ENV=stage` is a watermarked sandbox, `v1` is billed) or an ffmpeg found on the host. `[FILL: which one the live site uses; sign in and open /api/video/status]`.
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
