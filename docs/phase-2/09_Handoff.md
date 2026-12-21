# Handoff for the final day (written 14 Nov 2026)

Submission is due **15 Nov 2026, 11:59 PM IST**. Suyash is away on the 15th; this page is for whoever submits. Everything below the line "Rule" is a task.

**Rule: do not invent anything.** No partner quote, date, confirmation, tester result or usage number that is not real. If something is missing, the submission says so. Never put the test login password in GitHub; it goes only in the Drive copy of `02_MVP_Access`.

## Links
- Live site: https://content-intellignce-startup.vercel.app/ (not `nexoralabs-nexoralabsai.vercel.app`, which asks visitors to sign in to Vercel).
- Repo: https://github.com/Iamdevsuyash/Content-Intellignce-Startup (private). All docs are in `docs/phase-2/` on `main`.
- Brief: `Phase 2 Deliverables_ MVP and Design Partners.md` (Suyash has it locally; the checklist in `07_Drive_Folder_Checklist.md` repeats it).

## What is done (on `main`)
- The usage admin page `/usage` and its CSV (`/api/usage/export`), for evidence.
- Drafts of all six items. **Paste-ready versions that fit the page limits are in `submission/`**: feature doc, pricing document, post-mortem. Use those, not the long originals. Check each fits (feature doc 2 pages, pricing 3, post-mortem 1) after pasting into Google Docs.
- Feedback log `04_Feedback_Log.csv`: 6 rows (Umang Derma 4, Eye One Optician 2). Import into a Google Sheet.
- Suyash recorded his two segments (A2 core workflow, B2 real usage).

## Honest position (say it in the demo's "honest gaps" and in the usage note)
- The brief needs 3 independent active partners. We have **Umang Derma** (team-run account; the owner emailed on 14 Nov that she liked the price and output but will not proceed), **Eye1Opticians** (workspace created 13 Nov, about one week of history; agreed to pay ₹999 for next month, unsure about recurring) and **One Optics** (no workspace). Do not describe Eye1 as an established user.

## Tasks, with a suggested owner
| # | Task | Owner |
|---|---|---|
| 1 | Record A1 and B1 | Debangsu |
| 2 | Record A3 | Chiranjeet |
| 3 | Record B3 and B4 | Ompal |
| 4 | Upload both parts, set "anyone with the link", test in an incognito window | whoever uploads |
| 5 | Give the faculty mentor **Read** access to the repo (GitHub, Settings, Collaborators) | any admin |
| 6 | Eye1: the owner emailed on 14 Nov (saved as `evidence/B_Eye1Opticians_owner_email_2026-11-14.png`). It says he used the product, liked it and plans to buy; it does **not** state ₹999. Send the confirmation message (`05_Pricing_Attempt.md` has a draft) to get the price in writing, and screenshot the reply with the number visible; ask the owner to post today | Debangsu |
| 7 | Dr. Agrawal's email (14 Nov 2026, 7:17 pm, from her own Gmail address to the team's address) is saved in this repo as `evidence/A_Umang_Derma_owner_email_2026-11-14.png`. Upload it to her partner folder in Drive | whoever builds the Drive folder |
| 8 | Usage exports for the two partners as of 13 Nov are in `evidence/` (`A_Umang_Derma_usage_2026-11-13.csv`, `B_Eye1Opticians_usage_2026-11-13.csv`; only each partner's own row, values unchanged; the full export with other users' businesses is deliberately not in the repo). After Eye1 posts, re-export `/usage?noemail=1` (Download CSV), cut to the partner rows, replace the file, and update the usage note in `03_Design_Partners.md` | Chiranjeet |
| 9 | Supabase Authentication, Users screenshot with email and display name blurred, one per partner | Ompal |
| 10 | Build the Drive folder with `07_Drive_Folder_Checklist.md`, put the test login in the Drive `02_MVP_Access` only | Debangsu |
| 11 | Run the three "Try this" tasks on the reviewer account and note the date | Chiranjeet |
| 12 | Open every link in an incognito window; submit the folder link through the mentor's form | whoever submits |

## Known issues to expect
- Generation on the live site stalled once for 13 minutes (free-tier quota or Vercel Hobby limit is the suspect; not diagnosed). Try again later in the day; do not film a long wait.
- The reviewer account has a post stuck on "Making..." to delete in the app, and needs 2 to 3 photos and a couple of finished posts.
- Videos carry a Shotstack watermark (sandbox mode). Say so on camera.
- `/usage` returns 404 unless you sign in with an email listed in `USAGE_ADMIN_EMAILS` (Vercel setting). The reviewer's email must **not** be on that list.
- Open PRs #22 (video hosting) and #27 (Hinglish switch) are drafts. Do not merge either before the deadline.
