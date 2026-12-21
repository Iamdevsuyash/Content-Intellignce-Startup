# Changelog

## Unreleased — `feature/vercel-ffmpeg`

- **Short videos on Vercel Hobby at no cost:** `ffmpeg-static` ships with the video routes and `findFfmpeg()` falls back to it when `FFMPEG_PATH` and `PATH` have no ffmpeg. New free-tier guard rails, all off unless set: `VIDEO_DAILY_LIMIT`, `VIDEO_DAILY_LIMIT_PER_WORKSPACE` (429 with a plain message; image posts keep working), `VIDEO_VOICEOVER_DAILY_LIMIT` (only the first N videos of the UTC day are narrated, the quality check explains a silent one) and `GENERATION_BUDGET_MS` (a retry that cannot finish before the function limit is skipped; ffmpeg stops 30 s earlier). New repository method `countGenerations`. See docs/guides/CONFIGURATION.md.
- **Render worker for Cloud Run:** `worker/render` (a small Node server plus Dockerfile and `deploy.sh`) renders a timeline with the same ffmpeg renderer and returns the MP4; the app sends it a JSON recipe with signed storage URLs (`remote-protocol.ts`, `remote.ts`). `RENDER_WORKER_URL` + `RENDER_WORKER_TOKEN` make it the first choice; a failing worker falls back to local ffmpeg (`VIDEO_RENDER_FALLBACK=off` to stop that). The editor render accepts it too. See docs/guides/CLOUD_RUN_RENDER.md. Tests: `render-worker.test.ts`.
- **Videos run in pieces, and the voice is spoken while the pictures are drawn:** with `GENERATION_HANDOFF=1` a video pauses before a stage that does not fit in the time left and the next poll continues it (`claimGenerationHandoff` makes sure only one does), so no request comes near Vercel's 300 s limit; a quality retry then gets a fresh run instead of being skipped. The narration needs only the script, so it is now spoken in parallel with picture generation and kept in storage until composition (one file per line, removed afterwards). Each run logs where the time went (`[sitare/pipeline] generation … done: script 4.1s, …`). Tests: `generation-handoff.test.ts`.
- **Faster videos on hosts with a time limit:** `VIDEO_SCENE_CONCURRENCY` and `VIDEO_IMAGE_ATTEMPTS` (both off unless set, videos only) draw all scenes at once and skip picture redraws.
- **Old videos are cleaned up:** `VIDEO_KEEP_LAST=5` makes each workspace keep only its newest 5 generated videos; older ones are deleted (file and row) when a new video is saved. Off unless set; uploads and published videos are never deleted. Logic in `src/lib/assets/video-retention.ts`.

## Unreleased — `enable-billing`

- **Plans and billing are on** (`plans`, `billing` flags). The billing migration is applied on the live database. Needs `BILLING_UPI_ID` (or `BILLING_UPI_QR_IMAGE`) and `BILLING_ADMIN_EMAILS` in the environment, or owners see "payment isn't set up". Real workspaces can no longer switch plans for free: the plan changes through an approved payment. See docs/guides/BILLING.md.

## Unreleased — `billing-admin-ledger`

- **Billing admins get a payments ledger, can record money they received themselves, and owners see "paid until" in Settings** (all behind the existing `plans` + `billing` flags, no migration). `/billing-admin/payments` lists every payment with totals (received, this month, paying now, monthly recurring, waiting) and `/api/billing/admin/export` downloads the CSV. A form on `/billing-admin` records a UPI-to-admin, bank-transfer or cash payment: created approved with the normal period rules and plan sync, amount as typed, reference unique across all payments. `PaymentCreate` gains optional `method` and `approval`; `BillingStore` gains `listAllPayments`; `Payment.method` is now one of `upi_qr | upi_direct | bank_transfer | cash` (the column was already a string). Settings shows the plan line with a renewal reminder. Logic in `src/lib/billing/ledger.ts` and `recordReceivedPayment`; tests `billing-ledger.test.ts`. See docs/guides/BILLING.md.

## Unreleased — `whatsapp-tracking-links`

- **WhatsApp tracking links on posts** (flag `waLinks`, off until the migration is deployed). Under a finished post, *WhatsApp link for this post* makes one short link per post, `/w/<code>`. A tap opens a WhatsApp chat with the business, with a message naming the post and a reference code (EN/HI, by the business's language), and is counted. Link-preview bots, HEAD requests and repeats from the same browser within 24 hours are not counted, and no visitor data is stored. The number is read at tap time from Settings (WhatsApp, else phone). New module `src/lib/wa-links`, table `WaLink` (migration `20261212090000_add_whatsapp_tracking_links`, RLS on), routes `/api/wa-links` and the public `/w/[code]`.

## Unreleased — `review-request`

- **Google review requests in Customer Follow-ups.** A business can save its Google "write a review" link (Settings → Contact, hours & doctors; new `details.contact.reviewUrl`, not shown on posts). The Today list then suggests a *Review request* for each person who visited today or in the last 3 days, at most once in 180 days per person, after reminders and follow-ups and before check-ins. The message (English and Hindi) thanks them and asks for honest feedback on Google with the link: no stars, rewards or "happy patients" wording, so it fits Google's review policy and the clinic advertising rules. Approved WhatsApp templates use `WHATSAPP_TEMPLATE_REVIEW`, with the link as `{{4}}`. Saving the onboarding contact step never clears the link.

## Unreleased — `gbp-post-format`

- **Post on Google.** Under a finished image post, a *Post on Google* section turns it into a Google Business Profile update: a 1200×900 image (the whole post on a landscape frame with the brand colour at the sides, drawn in the browser), the text Google accepts (headline first, hashtags and phone numbers taken out, at most 1,500 characters, cut at a sentence end), which of Google's buttons to pick (clinics get "Learn more", because the advertising rules forbid inviting bookings or calls) and how to post it. Posting stays by hand; there is no Business Profile API connection. Logic in `src/lib/google-post`; flag `googlePost` (on, kill switch).

## Unreleased — `ayush-rules-packs`

- **Homeopathy and Ayurveda clinics.** Two new kinds of business (`healthcare-homeopathy`, `healthcare-ayurveda`) with their own packs in onboarding, and a new `ayush-india` compliance ruleset. It applies the NMC patterns (labelled as applied by Sitare) and, behind the `ayushRules` flag (off until legal review), flags claims to treat conditions listed in the Drugs and Magic Remedies Act (kidney stones, piles, diabetes, infertility and others) in English, Hindi and Hinglish, while letting education about those conditions through. Generation prompts for AYUSH clinics always avoid those claims. Changing between a clinic type under NMC and one under AYUSH keeps the doctor's own switches.

## Unreleased — `clinic-packs-dental-physio`

- **Dental and Physiotherapy clinic packs.** Dental clinics now get their own suggestions (services, audiences, photo checklist, post types such as "What happens in a treatment" and "Children's teeth", and seasons such as winter sensitivity, festival sweets and World Oral Health Day) instead of the generic clinic pack. Physiotherapy is a new kind of business (`healthcare-physio`) in onboarding, with its own pack (exercise and posture posts, seasons such as winter joint stiffness and World Physiotherapy Day) and the clinic advertising rules. A test checks that no pack suggestion trips the clinic advertising check.

## Unreleased — `whatsapp-inbox`

- **WhatsApp inbox** (flag `whatsappInbox`, off): customers' messages to the business's number, including replies to campaigns, are stored and shown in an Inbox tab on `/whatsapp`; the business replies inside Meta's 24-hour service window and sees delivery ticks. Needs migration `20261208090000_add_whatsapp_inbox` deployed before the flag is turned on. Idea from the MIT-licensed wacrm project; no code copied. Never run against live Meta.

## Unreleased — `trend-image-templates`

- **Image posts now look like the trend they came from.** When a post starts from a trend on Content Ideas, the storyboard stage gets the trend's kind (seasonal, topic, hashtag, format, industry) as well as its name and angle, and tells the model which of the five layouts suit it and what the picture should show (for example diyas and marigolds for Diwali). The image prompt carries the same imagery cue. The composer draws a header strip across the top ("FESTIVE SEASON · Diwali shopping"), planned like the facts strip so it never overlaps the text. Solemn occasions get calm layouts only (`framed`, `split`), whatever the model picked, and a respectful "In remembrance" strip. Logic is in `src/lib/pipeline/trend-style.ts`; the strip is `compose/header-render.ts`. Posts started without a trend are unchanged; videos are not affected.

## Unreleased — `feature/editor-memes`

- **Famous Indian memes in the Video Studio** (Memes tab, `GET /api/editor/memes`): 18 famous Indian meme formats ranked for the business's industry, the owner's own words and what is hot on Indian meme pages this week (titles read from public Reddit feeds, cached per community, safety-filtered, shown with a link). One tap adds a ready caption (English or Hindi) to the video on the existing caption-bar meme card; no picture or text is copied from a post. `EDITOR_MEMES_SCRAPE_DISABLED=true` turns the scraping off. Live check: `npx tsx scripts/memes-live.ts`.

## Unreleased — retention and WhatsApp campaigns join the MVP

- Patient Follow-ups (`/retention`) and WhatsApp Campaigns (`/whatsapp`) are part of the MVP: flags `retention` and `whatsappMarketing` are now on. MVP_SCOPE, CLAUDE.md, README, USER_GUIDE and FEATURES updated to match. Campaigns have only run against the offline mock, never live Meta.

## Unreleased — `feature/live-trend-pipeline` merged with `main` (2026-10-18)

- One trend engine: `main`'s background fetcher (`src/lib/trends`) feeding Content Ideas stays, and takes from the branch its location model (PIN code → state, city, customer languages; `WorkspaceLocation`, set in onboarding and Settings), festival calendar (`LocalEvent`, `data/local-events`), daily source health (`SourceHealthDaily`) and the other improvements listed in `docs/reference/ARCHITECTURE.md`. The branch's on-demand scan, Trends page, ranking v2, learning loop and nightly weights job were not merged; they remain on `feature/live-trend-pipeline`.
- The Business Co-worker, Customers / Patients and portal, Appointments, Stock & Margins and plans are merged behind flags that are off (`coworker`, `customers`, `appointments`, `stock`, `plans`). Every workspace stays on the `starter` plan until billing exists.
- Hugging Face Space image provider; local email/password sign-in for development without Supabase (never on in production with Supabase configured).
- Merged with `main`'s docs layout and split Prisma schema: `CoworkerBrief` and the trend models in `prisma/schema/intelligence.prisma`; customers, assistant, stock and appointments in a new `prisma/schema/operations.prisma`; `Workspace.plan` in `business.prisma`.
- **WhatsApp marketing campaigns** (flag `whatsappMarketing`, branch `feature/whatsapp-marketing`): connect a WhatsApp Business Account through the Meta Cloud API, sync approved templates, manage contacts with recorded consent and opt-out, build, preview, schedule and send campaigns through a batched, retry-safe queue, and see delivery results from signed Meta webhooks. Multi-tenant, no plan quotas, offline `mock` mode for development. Never run against live Meta; see docs/WHATSAPP_MARKETING.md.

## 0.5.0 — 2026-10-07

- **Live trend pipeline** (`src/lib/trend-intel/`, Trends → *Live trends for your business*): scrapers for Google Trends (country + state), local Google News, Google search demand, X (trends24/getdaytrends), YouTube Shorts, Instagram hashtags (Graph API → public → best-hashtags), Reddit (OAuth → RSS), memes (Reddit, imgflip, YouTube), LinkedIn (via Google News) and local weather/AQI. Polite shared HTTP cache, per-source health reports.
- Ranking with momentum, locality (city > state > country), recency and cross-platform corroboration; safety filter for tragedy, crime, politics, communal and adult topics.
- Business matching through the provider-agnostic LLM layer, with a rules playbook when no key is set; **Create post from this trend** runs the existing pipeline with the trend in the copy and art direction (`GenerationInput.trend`).
- Hugging Face Space image provider (FLUX.1-schnell; works without a key within a small quota); WebP → PNG for the composer.
- Local email/password sign-in for development without Supabase (`LOCAL_AUTH`).
- Migration `20261007120000_add_trend_scans` (with RLS). Live checks: `npm run trends:scan`, `npm run trends:pipeline`. 133 tests.
- Fixed: `useEffect` cleanups returning `scrollIntoView`'s Promise in newer Chrome (co-worker, customers, portal).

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
