# Demo video script and shot list

Record on the **deployed** URL with the URL bar visible. No slides, mockups or localhost. Two Looms of up to 5 min
(Part A, Part B), or one unlisted video up to 10 min. Every team member presents at least one segment and says
their name. Use a partner's real data with permission (blur names, phone numbers, amounts if asked); no
"test123" content.

## Part A (up to 5 min)

**Plan at a glance** (presenters are read from the team's plan, in order; confirm the mapping before recording)

| Seg | Segment | Length | Presenter | On screen |
|---|---|---|---|---|
| A1 | Problem and users | 0:30 | Debangsu | Landing page of the deployed site |
| A2 | Core workflow (one take) | 3:30 | Suyash | Signed in to Umang Derma's workspace |
| A3 | When things go wrong | 1:00 | Chiranjeet | Follow-ups: add-patient form |
| B1 | Built from feedback | 2:00 | Debangsu | Old and new behaviour |
| B2 | Real usage | 1:00 | Suyash | `/usage?noemail=1`, then Supabase Users with emails blurred |
| B3 | Under the hood | 1:00 | Ompal | Architecture diagram |
| B4 | Honest gaps | 0:30 | Ompal | Face, or a plain slide listing the gaps |

Every one of the four members presents at least once (Debangsu, Suyash, Chiranjeet, Ompal). Each says their name at the start of their segment.

| Segment | Time | Presenter | What to say and show |
|---|---|---|---|
| A1 Problem and users | 30 s | Debangsu | On the landing page of the deployed site (URL bar visible). One sentence on the problem (a small clinic or shop owner has no time or skill to make good posts and no way to bring customers back). One sentence on the segment: skin clinics and optical shops in Lucknow. Name the design partners: Umang Derma, Eye One Optician and One Optics (say "two optical shops in Lucknow" instead if the two optical shops have not agreed to be named). |
| A2 Core workflow, one continuous take | 3.5 min | Suyash | Already signed in to Umang Derma's workspace (partner consent for showing it: `[FILL]`). Say first, in one sentence, that our team runs this workspace on the clinic's behalf with its permission (it is not the clinic's staff using it). Then do the normal flow: open **Content Ideas** (`/ideas`), pick a live local trend, **Make post**, watch the progress in **Create Post** (`/generator`), read the quality-check result, change one line of copy (regenerate without redoing the picture), then **Make video** or open the finished post. End on the branded result with logo and contact strip. Do not cut inside this segment. |
| A3 When things go wrong | 1 min | Chiranjeet | On the **Follow-ups** add-patient form (`/retention`, contact dialog). Order per the team guide: (1) start adding a patient with the phone empty: **Save** stays disabled until name and phone are filled (there is no error text, so say "the app will not let us save it", not "it shows an error"); (2) add the made-up test patient once, then add the same number again and hold on the message "A contact with this phone number already exists" (API 409) for three seconds; (3) optional: Create Post with an empty topic. **Do not say "consent is mandatory" when adding a patient.** The consent box is optional on the form; it is enforced when sending (a patient with consent unknown shows a "consent unknown" badge and cannot be messaged through the API). Use a made-up name and number, never a real patient. Run the exact path once beforehand and re-word the narration to what you see. |

Other failure paths, if the add-patient form is not usable on the day:
1. Empty or new account: sign up a fresh workspace and open `/assets` and `/generator` before onboarding is done.
2. Missing field: submit Create Post with no topic.
3. Provider outage: needs a server with `AI_FALLBACK_TO_MOCK=false` and a bad key, so only do this on a throwaway
   deployment, never the partners' one. Check the actual behaviour first and do not claim a message that is not there.

## Part B (up to 5 min)

| Segment | Time | Presenter | What to show |
|---|---|---|---|
| B1 Built from feedback | 2 min | Debangsu | Old and new behaviour side by side for two or three changes shipped because a partner asked: show the old way (screenshot or earlier build), then the new one live. Say who asked, when, and what changed; show the commit or PR. **Must match rows in the feedback log** (`04_Feedback_Log.csv` now has three rows: 20 Oct full social media management, 20 Oct generation wait and side-by-side preview, 23 Oct trends in English not Hinglish; the 23 Oct Hinglish trends item is **shipped** (12 Nov, PR #28, show the Ideas page and the PR); the two Umang Derma items are planned or in progress, so say "not live yet"). Partners per the log: Umang Derma (20 Oct, two items), Eye One Optician (23 Oct, Hinglish trends). If the "Patients" to "Customers" rename or the Hindi interface came from a partner, show those instead, because they are live. |
| B2 Real usage | 1 min | Suyash | the `/usage?noemail=1` page (names kept, owner emails hidden; use `?anon=1` if a partner does not want to be named), then the Supabase Authentication Users screen with email and display name blurred for creation dates. Say accounts, records created, last active, by week, and say which activity is team-run (Umang Derma) and which partners have little or none. The Supabase behind it is live: SELECT only, never edit rows on camera. |
| B3 Under the hood | 1 min | Ompal | Architecture diagram on screen; talk track below. |
| B4 Honest gaps | 30 s | Ompal | On camera, or one plain slide listing the gaps below. |

Note on slides: the brief says "no slides" for the product demo. A diagram (B3) and a gaps list (B4) are not the product, so keep them short and put the diagram in the repo or docs so the URL bar is still visible; use face-to-camera for B4 if in doubt.

### Under the hood (talk track)

- Frontend and backend: Next.js (App Router) and TypeScript; the browser never calls an AI provider. It calls our API routes.
- Flow: Browser, our API, the generation orchestrator (stages: script, storyboard, picture choice, image generation, composition, quality check), then the AI abstraction layer, then a provider.
- Database and storage: PostgreSQL on Supabase with row-level security per workspace; brand assets in private Supabase Storage. Auth is Supabase email and password.
- Hosting: Vercel Hobby, a Vercel cron for local trends, video rendering through Shotstack (`SHOTSTACK_API_KEY` is set in Production; the sandbox mode, which puts a Shotstack watermark on videos, has been seen on some of ours); PR #22 (bundled ffmpeg, Cloud Run worker) is not merged.
- Outside services (keys confirmed set in Vercel on 13 Nov 2026): Gemini (also voiceover), Cloudflare FLUX for pictures, Shotstack for video, Calendarific, plus Google Trends RSS and GDELT which need no key; a general model key whose provider is `[FILL]`.
- Where AI is used: idea matching to the business, script and storyboard, picture generation, quality review (copy and vision), and the voiceover. Provider-agnostic: Claude, OpenAI and Gemini are swappable.

### Honest gaps (say these; source: `docs/reference/LIMITATIONS.md`)

- WhatsApp Campaigns have only run against an offline mock, never live Meta. Follow-ups are assisted (the owner taps a wa.me link); the API sending path has not run live.
- Publishing to Instagram/YouTube is built but off and unproven against a real account. Owners download and post themselves.
- No payments or billing: plans are list prices only.
- Videos can carry a Shotstack watermark because the hosted renderer is in its free sandbox mode; a production key removes it and is billed per minute.
- Free-tier AI quotas limit how many posts and narrated videos run per day.
- Hindi interface and Hindi on-screen text are AI-written and not yet reviewed by a native speaker.
- Clinic advertising-rule check only warns and can miss wording; not legal advice.
- Requested by Umang Derma and not built: fully automated posting to her accounts, managing her Facebook Meta Business Suite and ad campaigns, and Google reviews. Closest today: the Video Studio edits her own recorded footage, and the generator writes the script.
- Done by hand: our team runs Umang Derma's account and creates its posts on the clinic's behalf; the pricing conversations and the partners' agreements were offline visits, with no payment system, so any payment is collected by hand (UPI or invoice).
- Requested and not built: Umang Derma's fully automated posting with her own face, Meta Business Suite, campaigns and Google reviews (20 Oct); a side-by-side preview while a post generates (in progress); from an outside tester, reels with AI-created scenes, carousel posts and better pictures from paid models.

## Optional, strongly encouraged

A 1 to 2 minute phone clip of a partner's staff using the product at their workplace, with permission.

## Before recording

- [ ] Partner data consent and blur list agreed
- [ ] Deployed build is the one partners use; test generation succeeded within the day's quota
- [ ] Run the core workflow once off camera so quota and renderer are warm
- [ ] Every segment has a named presenter (see the plan at a glance; confirm the name order)
- [ ] Umang Derma has agreed to be shown, and the blur list covers names and phones in A2, A3 and B2
- [ ] Duplicate-phone message in A3 checked on the deployed build
