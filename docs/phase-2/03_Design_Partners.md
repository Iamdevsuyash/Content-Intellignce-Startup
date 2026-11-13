# Design partners: confirmations and usage evidence

One subfolder per partner in the Drive folder `03_Design_Partners/<PartnerName>/`, each holding a confirmation and
a usage export. Needs **3 active partners**. Faculty will phone at least one.

## Eligibility check (all must be true, per partner)

- [ ] An operating business, not a consumer
- [ ] Independent of every team member: not a relative, family member or personal friend
- [ ] Uses the product for real work, not dummy data
- [ ] Used it in at least 2 of the 3 weeks before 15 Nov
- [ ] Gave feedback at least twice, both in the feedback log

## Partner tracker (fill from real facts only)

| Partner | Owner and role | City and type | Start date | People using it | Confirmation form | Usage export done | Feedback entries |
|---|---|---|---|---|---|---|---|
| A: Umang Derma | Shipra Agrawal, owner | Lucknow, skin (derma) clinic | Account created 12 Oct 2026 per Supabase Auth (the team guide says "since September"; reconcile before anything is signed or said on video) | `[FILL]` | `[FILL: email / signed letter / WhatsApp screenshot]`; agreed to be named on video | no | 2 logged (20 Oct, both in progress); needs the person named and exact words |
| B: Eye One Optician | Jay Tiwari, owner | Lucknow, optical shop | `[FILL]` | `[FILL]` | `[FILL]`; agreement to be named on video not confirmed | no | 1 logged (23 Oct, in progress); needs 1 more |
| C: One Optics | `[FILL]` | Lucknow, optical shop | `[FILL]` | `[FILL]` | `[FILL]`; agreement to be named on video not confirmed | no | 0 |

## How to word it (keep this accurate)

- **Umang Derma:** the clinic allowed the team to use the product on its behalf. A team member created the posts and ran the
  account with the clinic's permission. Write the confirmation letter and the "People using it" cell to match: the owner
  confirms what they actually agreed to and used, not that their staff use it daily if they do not. Say it once in
  Honest gaps (B4): "For Umang Derma a teammate ran the account on the clinic's behalf, with their permission."
- Emails and logins never go in the submission. Blur them, or use `/usage?anon=1`.
- Start date: use the date from the confirmation, not "September" (the account was created 12 Oct 2026).
- Feedback rows must be words the partner actually said, with the partner named. Do not attribute a teammate's own
  suggestion to the clinic.

## Confirmation letter (partner adapts; English or Hindi accepted)

Accepted forms: an email from the business's or owner's address, a signed letter on letterhead or with the
stamp (scanned PDF), or a WhatsApp message from the owner with the number visible in the screenshot.

**English**

> To the Startup Program Faculty, Sitare University, Lucknow
>
> I, [name], [role] at [business name], [city], confirm that our business has used Sitare, built by [team name], since [start date].
>
> We use it for [what they use it for, in their words], about [daily / 3 times a week / weekly]. [Number] people in our business use it.
>
> No member of the team is my relative or personal friend. Sitare faculty may contact me at [phone] or [email] to verify this.
>
> [Signature and business stamp, if available] · [Date]

**Hindi** (AI-written draft; have a native speaker check it before sending it to a partner)

> सेवा में,
> स्टार्टअप प्रोग्राम फैकल्टी, सितारे यूनिवर्सिटी, लखनऊ
>
> मैं, [नाम], [बिज़नेस का नाम], [शहर] में [पद] हूँ। मैं पुष्टि करता/करती हूँ कि हमारा बिज़नेस [टीम का नाम] द्वारा बनाए गए Sitare का उपयोग [शुरू करने की तारीख] से कर रहा है।
>
> हम इसका उपयोग [अपने शब्दों में काम] के लिए करते हैं, लगभग [रोज़ / हफ़्ते में 3 बार / हफ़्ते में एक बार]। हमारे बिज़नेस में [संख्या] लोग इसका उपयोग करते हैं।
>
> टीम का कोई भी सदस्य मेरा रिश्तेदार या व्यक्तिगत मित्र नहीं है। सत्यापन के लिए सितारे फैकल्टी मुझसे [फ़ोन] या [ईमेल] पर संपर्क कर सकती है।
>
> [हस्ताक्षर और बिज़नेस की मोहर, यदि हो] · [तारीख]

## Usage evidence per partner

A screenshot or CSV showing, for that partner only: account creation date, number of active users, records
created (generations, follow-up outreaches, campaigns, uploaded assets), and activity by week for the last 4
weeks. Hide personal data.

### Where each piece of evidence comes from

| Evidence | Best source | How |
|---|---|---|
| Account creation date, members, records created, activity by week for 4 weeks, last active | **The `/usage` page and its CSV** (our own database, which is the Supabase Postgres in production) | Set `USAGE_ADMIN_EMAILS` on the deployment, sign in as that email, open `/usage`. `?anon=1` hides names and emails for screenshots; `Download CSV` gives the export the brief asks for. Read-only. |
| That people really logged in, and when | **Supabase dashboard, Authentication, Users** | Columns "Created at" and "Last sign in at" per account. Only the latest sign-in is kept, so screenshot it the week you submit. Our app tables do not record sign-ins. |
| The actual rows (posts, assets, customers) | **Supabase, Table Editor** (`ContentGeneration`, `Asset`, `RetentionContact`, `RetentionOutreach`, `WaCampaign`) | Filter by `workspaceId`. Blur names, phones and amounts. Use SELECT only in the SQL Editor; there is no staging database. |
| Uploaded photos and rendered posts and videos | **Supabase, Storage** | Object list per workspace shows count, size and upload dates. |
| Requests to the live app, errors, and the daily trend job | **Vercel project: Logs and Cron** (and Web Analytics if you enable it) | Filter by route, for example `/api/generations`. Log retention is short on free plans, so capture screenshots as you go. |
| AI usage and cost | `GET /api/ai/config` (today's use per model) and `ContentGeneration.costUsd`; the Gemini and Cloudflare consoles | Useful for the "under the hood" and cost lines, not for proving a partner used it. |
| What was shipped because of feedback | **Git**: commit and PR links | Paste the link in the feedback log's Evidence column. |
| The business is real and independent, and said it used the product | **Partner's own words**: confirmation letter, WhatsApp or email screenshots, call notes, optional phone clip | Cannot come from the product. Faculty will phone one partner per team. |

Limits to say honestly: "active" in `/usage` means the business created something (a post, photo, customer, follow-up
or campaign). It does not measure time in the app or page views. "Follow-ups opened" counts the owner opening the WhatsApp
link, not a confirmed delivery. "Active people" counts distinct people who made a post or campaign in 28 days.
The usage page has been checked only against a throwaway local database with made-up rows, not yet against the live one.

- [ ] Partner A: `/usage` CSV row and screenshot (names blurred), Supabase "Last sign in" screenshot
- [ ] Partner B: the same
- [ ] Partner C: the same

## Usage evidence note (submit this page with the exports)

Written plainly so a reviewer is not surprised. Counts are rows our database holds, read-only, on 12 Nov 2026 (refresh
from `/usage?noemail=1` and re-date this note on the day you submit). Active here means the business created something.

**Umang Derma (Partner A).** The clinic's workspace was created on 12 Oct 2026. It holds 12 posts, 5 new versions, 3 uploaded
photos, 2 follow-up contacts and 8 follow-ups opened; its last recorded activity was 26 Oct 2026. **The account is team-operated:**
a member of our team created the posts and ran the account on the clinic's behalf, with the clinic's permission. The clinic
shared no login or data, and its own staff did not create this content. The owner reviews what we make and has not used the
product herself. This is evidence that the product produces usable work for a clinic, not that the clinic's staff use it.

**Eye1Opticians (Partner B).** Our database showed no Eye1 workspace on 12 Nov; a workspace named Eye1OpticiansPLUS was created on 13 Nov 2026.
The owner has been shown the product, has not yet used it consistently over time, and agreed to continue next month at
₹999 a month. Usage by week is `[FILL: from /usage on the day you submit]`; if it is zero, say so.

**One Optics (Partner C).** No workspace and no usage `[FILL: update if this changes]`.

**What this does not show.** Three independent partners each active in 2 of the last 3 weeks. If `/usage` does not show that
on the day you submit, state which requirement is not met and why, and do not count accounts that have not been used.

**Where the evidence is.** The `/usage` CSV and screenshots (names kept, emails hidden with `?noemail=1`), the Supabase Users
screenshot for creation dates (email and display name blurred), and the partner confirmations. The pricing conversations
with both owners were offline around 26 Oct 2026 and can be confirmed by phone.
