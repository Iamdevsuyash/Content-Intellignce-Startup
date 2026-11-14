# Sitare: MVP feature documentation

Status values (from the brief): **Live** works end to end with no manual steps. **Partial** works with known gaps.
**Manual** means the team does it by hand behind the scenes. **Planned** is not built yet.

> Statuses below come from `docs/reference/LIMITATIONS.md` and `docs/MVP_SCOPE.md`. Before submitting, confirm each
> against the **deployed** build. "Used by" is from our own database counts (13 Nov 2026 export) and the team's account of the visits; "Not tracked" means the app does not record it, so the team should confirm with the partner. Every feature shown in the
> demo must appear in this table.

## 1. Summary

Sitare is for owners of small clinics and local shops who have no time or design skill for social media. They
enter their business and brand once, upload real photos, and Sitare suggests what to post now (using local and
seasonal trends), writes the copy, and produces a finished branded image post or a 15 to 30 second video with
their logo, colours and contact details. It then helps them bring customers back with assisted WhatsApp
follow-ups. A business would pay because it replaces a freelancer or an unused social account, and a missed
follow-up is a lost patient. The evidence so far: Umang Derma's workspace holds 13 posts and 8 follow-ups opened (read-only count from the 13 Nov 2026 export; the account is run by the team on the clinic's behalf, see `03_Design_Partners.md`), and Eye1Opticians told us at a visit he would pay ₹999 for next month, and wrote on 14 Nov that he is considering buying it going forward. Refresh the counts from `/usage` on the day you submit.

## 2. Feature table

| Feature | What it does for the user | Used by | Status | Requested by |
|---|---|---|---|---|
| Business profile and onboarding (English, Hindi) | Five-step setup of business, services, contact, doctors and colours; the AI uses it in everything it writes | Umang Derma (set up by the team on its behalf); Eye1Opticians (workspace created 13 Nov 2026) | Live (Hindi text unreviewed by a native speaker) | No request logged |
| Brand assets | Upload logo and photos; the generator prefers the business's real photos over generated ones | Umang Derma: 3 photos uploaded (13 Nov export) | Live | No request logged |
| Content Ideas with live local trends | Ranked ideas matched to the business and its city from Google Trends, news and the festival calendar; one tap to make a post | Not tracked (ideas are not counted in `/usage`) | Live (daily refresh) | Eye One Optician (23 Oct): trends in Hinglish, not English; shipped 12 Nov 2026 (PR #28) |
| Create Post (image) | Topic to branded 1080x1350 post: script, picture choice or generation, composition, quality check | Umang Derma: 13 posts (13 Nov export; team-run) | Live (daily free-tier AI quota applies) | Umang Derma (20 Oct): a side-by-side preview while a post is generated, because the wait loses attention; in progress |
| Versions and regeneration | Change the words, pick another photo, or redraw, without losing the earlier version | Umang Derma: 5 new versions (13 Nov export) | Live | No request logged |
| Quality check | Checks copy, spelling, readability, call to action and pictures; sends failures back to the stage at fault | Runs automatically on every post, so on Umang Derma's 13 | Live | No request logged |
| Clinic advertising-rule warnings | Flags risky wording (NMC 2026 notice) and adds a doctor facts strip | Applies automatically to clinic workspaces such as Umang Derma; not tracked whether the owner read them | Partial (a warning heuristic, misses wording, not legal advice) | No request logged |
| Create Post (short video) | 15 to 30 s vertical video with motion, text, subtitles, closing brand card, voiceover | Not tracked (videos are not counted in `/usage`; confirm with the team) | Partial (renders through Shotstack; Vercel timing not verified; narration limited per day; watermarked if `SHOTSTACK_ENV` is `stage`) | No request logged |
| Video Studio | Cut and trim the owner's own footage, add hook and follow-up cards, export MP4 | Not tracked (confirm with the team) | Partial (preview is silent and approximates transitions) | Umang Derma (20 Oct) wants to record her own face from our script, which is the own-footage path; partly covered |
| Customer Follow-ups (assisted) | Daily list of who to message (reminder, follow-up, check-in), message in English or Hindi, opens WhatsApp prefilled | Umang Derma: 2 contacts, 8 follow-ups opened (13 Nov export; the owner opening the WhatsApp link, not confirmed delivery) | Partial (the owner taps send; the API path has never run live) | No request logged |
| WhatsApp Campaigns | Bulk, consent-gated sends through the Meta Cloud API | None | Partial (only run against an offline mock; never live Meta) | No request logged |
| Publish to Instagram or YouTube | Post or schedule from the app | None | Planned (built behind a flag, never run against a real account) | Umang Derma (20 Oct): a fully automated system that posts to her social accounts and manages Meta Business Suite; not built beyond a flagged, unproven publisher |
| Billing and plans | Pay for a plan in the app | None | Planned (no payment integration) | No request logged (Eye1Opticians agreed to pay ₹999 for next month, not yet sure about recurring, collected by hand) |

## 3. Architecture

- **Stack:** Next.js 16 (App Router), TypeScript, Tailwind and shadcn/ui, Prisma on PostgreSQL, Zod validation.
- **Hosting:** Vercel Hobby plan (team, 13 Nov 2026); Vercel Cron for the trend fetcher. **Video rendering: Shotstack.** The Vercel Production environment has `SHOTSTACK_API_KEY` and `SHOTSTACK_ENV` set and no `VIDEO_RENDERER` or render-worker variable, and `main` has no bundled ffmpeg (that and the Cloud Run worker are on PR #22, not merged), so the automatic choice is Shotstack. Whether `SHOTSTACK_ENV` is `stage` (free, watermarked) or `v1` (billed) is hidden as a secret: The team has seen the Shotstack watermark on some videos (13 Nov 2026), which is what the sandbox (`stage`) mode does, so treat video output as watermarked until the key is switched to production mode..
- **Database and storage:** Supabase PostgreSQL with row-level security per workspace; Supabase Storage for private brand assets and renders.
- **Auth:** Supabase email and password; workspaces with Owner, Member and Viewer roles.
- **AI:** the browser never calls a provider. Browser, then the Sitare API, then the generation orchestrator, then a provider-agnostic layer (LLM: Claude, OpenAI, Gemini; pictures: Cloudflare FLUX or Gemini; speech: Gemini TTS) with key rotation and a model chain.
- **Outside services:** Google Trends RSS and GDELT (no key), Calendarific (`CALENDARIFIC_API_KEY` set), Cloudflare (`CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` set, for FLUX pictures), Gemini (`GEMINI_API_KEY` set; also text-to-speech), the text model, provider Gemini and model `gemini-3.5-flash` (`AI_API_KEY`, `AI_PROVIDER`, `AI_MODEL` set in Vercel), Shotstack (video); wa.me links for follow-ups. Key names confirmed from the Vercel environment screen on 13 Nov 2026.
- Diagram: see the request-flow diagram in `docs/reference/ARCHITECTURE.md`.

## 4. Known limitations

From `docs/reference/LIMITATIONS.md` (keep this list honest and short for the reviewer):

- Free-tier AI quotas cap daily posts, videos and narration; steady use needs a paid key.
- Videos can carry a Shotstack watermark (sandbox mode, seen on some videos); removing it means a production key, billed per rendered minute.
- Videos take about 1 to 3 minutes and need a server renderer; videos render on Shotstack from Vercel Hobby, whose function time limit has not been timed against a full render on the live site.
- No job queue: a stalled generation is marked failed after 10 minutes.
- WhatsApp Campaigns and API-sent Follow-ups have not run against a live WhatsApp Business account.
- Publishing and performance read-back are built but off and unproven live.
- Hindi interface text and Hindi on posts need native-speaker review; part of Settings is English only.
- No payments, so pricing is list prices only.
- Picture quality is limited by the free image models in use; an outside tester hopes paid models will improve it.
- **Formats:** "Make post" produces one image, not a multi-slide carousel (carousel exists as an idea format only), and videos are built from pictures with motion, text and voiceover, not from AI-generated video scenes. An outside tester asked for both.
- Bugs from the outside test: none reported in the review the team received (a friend, 13 Nov 2026 or earlier; see `02_MVP_Access.md`).
