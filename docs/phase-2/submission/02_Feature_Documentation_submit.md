# NexoraLabsAI (Sitare): MVP feature documentation

Status: **Live** = works end to end with no manual steps. **Partial** = works with known gaps. **Manual** = we do it by hand. **Planned** = not built.
Counts are from our own database, read-only, 13 Nov 2026 export (refresh on submission day).

## 1. Summary

Sitare is for owners of small clinics and local shops who have no time or design skill for social media. They enter their business and brand once and upload real photos. Sitare suggests what to post now using local and seasonal trends, writes the copy, and makes a finished branded image post or a 15 to 30 second video with their logo, colours and contact details. It then helps them bring customers back with assisted WhatsApp follow-ups. A business would pay because it replaces a freelancer or an unused social page, and a missed follow-up is a lost patient. Evidence so far: Umang Derma's workspace (run by our team on the clinic's behalf) holds 13 posts and videos and 8 follow-ups opened; Eye1Opticians told us at a visit he would pay ₹999 for next month, is unsure about paying every month, and wrote on 14 Nov that he is considering buying it going forward; Umang Derma declined in writing on 14 Nov because it needs one agency for social media, Google and ads.

## 2. Feature table

| Feature | What it does for the user | Used by | Status | Requested by |
|---|---|---|---|---|
| Business profile and onboarding (English, Hindi) | Five-step setup; the AI uses it in everything it writes | Umang Derma (set up by us); Eye1Opticians | Live (Hindi text not reviewed by a native speaker) | None logged |
| Brand assets | Upload logo and photos; real photos are preferred over generated ones | Umang Derma: 3 photos | Live | None logged |
| Content Ideas with live local trends | Ranked ideas from Google Trends, news and the festival calendar; one tap to make a post | Not tracked | Live (daily refresh) | Eye One Optician, 23 Oct: trends in Hinglish. Shipped 12 Nov (PR #28) |
| Create Post (image) | Topic to a branded 1080x1350 post: copy, picture, composition, quality check | Umang Derma: 13 posts (team-run) | Live (free-tier AI quota applies) | Umang Derma, 20 Oct: a preview while it generates. In progress |
| Versions and regeneration | Change words, pick another photo or redraw, keeping earlier versions | Umang Derma: 5 versions | Live | None logged |
| Quality check | Checks copy, spelling, readability, call to action and pictures; sends failures back | Runs on every post | Live | None logged |
| Clinic advertising-rule warnings | Flags risky wording (NMC 2026 notice), adds a doctor facts strip | Applies to clinic workspaces | Partial (a heuristic, not legal advice) | None logged |
| Create Post (short video) | 15 to 30 s vertical video with motion, text, subtitles, voiceover, brand card | Not tracked | Partial (Shotstack sandbox adds a watermark; narration limited per day) | None logged |
| Video Studio | Trim the owner's own footage, add hook and follow-up cards, export MP4 | Not tracked | Partial (silent preview) | Umang Derma, 20 Oct: record her own face from our script |
| Customer Follow-ups (assisted) | Daily list of who to message; message in English or Hindi opens in WhatsApp | Umang Derma: 2 contacts, 8 opened | Partial (owner taps send; API path never run live) | None logged |
| WhatsApp Campaigns | Bulk, consent-gated sends through Meta Cloud API | None | Partial (only an offline mock) | None logged |
| Publish to Instagram or YouTube | Post or schedule from the app | None | Planned (built behind a flag, never run live) | Umang Derma, 20 Oct: fully automated posting and Meta Business Suite |
| Billing and plans | Pay for a plan in the app | None | Planned (no payment integration; payments are collected by hand) | None logged |

## 3. Architecture

- **Stack:** Next.js 16 (App Router), TypeScript, Tailwind, Prisma on PostgreSQL.
- **Hosting:** Vercel Hobby, with Vercel Cron for the daily trend fetch. Video is rendered by Shotstack (sandbox mode, so watermarked).
- **Database and storage:** Supabase PostgreSQL with row-level security per workspace; Supabase Storage for photos and renders. Auth: Supabase email and password.
- **AI:** the browser never calls a provider. Browser, then our API, then a generation orchestrator, then a provider-agnostic layer. Text: Gemini (`gemini-3.5-flash`), also text-to-speech. Pictures: Cloudflare FLUX.
- **Other services:** Google Trends RSS, GDELT, Calendarific (trends); wa.me links for follow-ups.

## 4. Known limitations

- Free-tier AI quotas cap daily posts, videos and narration. Generation can be slow and has stalled once on the live site.
- Videos carry a Shotstack watermark until a paid key is used; they take 1 to 3 minutes.
- "Make post" makes one image, not a multi-slide carousel. Videos are built from pictures with motion, not AI-generated scenes. An outside tester asked for both, and for better pictures from paid models.
- WhatsApp Campaigns, API-sent follow-ups and publishing have not run against live accounts.
- Hindi text needs native-speaker review. No payments yet.
- The "Try this" script was reviewed by one outside tester (a friend of the team) who reported no bugs.
