# Drive folder checklist: assemble and submit

Deadline: **15 Nov 2026, 11:59 PM IST.** Submit the folder link through the form your faculty mentor shared. Do this
the evening before, not the last hour.

## Folder to create: `<TeamName>_Phase2`

Share it with the faculty mentor (view access is enough). In the Drive "Share" box choose "Anyone with the link can view" only if your
mentor asks for it; otherwise add their email.

| Drive item | What to put in it | Source in this repo | Format |
|---|---|---|---|
| `00_README` | Team, product, links to everything | `00_README.md` | Google Doc |
| `01_Demo_Video` | Links to Part A and Part B (unlisted Loom or YouTube) | `01_Demo_Video_Script.md` is the script, not the deliverable | Google Doc with two links |
| `02_MVP_Access` | Live link, reviewer login, "Try this" script, repo link, feature doc | `02_MVP_Access.md`, `02_Feature_Documentation.md` | One Google Doc, 1 to 2 pages |
| `03_Design_Partners/` | One subfolder per partner, each holding a written confirmation and a usage export | `03_Design_Partners.md` (letters, usage evidence note) | Screenshots, PDFs, CSV |
| `04_Feedback_Log` | The feedback log | `04_Feedback_Log.csv` | Google Sheet (File, Import, Replace spreadsheet) |
| `05_Pricing_Attempt` | The pricing document and the recording or notes | `05_Pricing_Attempt.md` | Google Doc, 2 to 3 pages |
| `06_Postmortem` | The post-mortem | `06_Postmortem.md` | One-page Google Doc |

Do not put anything from `docs/phase-2/INTERNAL_NOTES.md` in the folder (it is local only), and never put a partner's login, a
password for any real account, or a phone number or email in a file you share.

## Steps, in order

1. [ ] Create the folder and share it with the mentor.
2. [ ] Convert the six documents above into Google Docs or the Sheet; paste text from this repo.
3. [ ] **03_Design_Partners:** for each partner, add the written confirmation (WhatsApp screenshot with the number visible, or an email or signed letter) and the usage export (`/usage?noemail=1` screenshot and the CSV row). Name the subfolders `A_Umang_Derma`, `B_Eye_One_Optician`, and `C_...` only if a third real partner exists.
4. [ ] Add the Supabase Authentication Users screenshot (email and display name blurred) to each partner subfolder for the account creation date.
5. [ ] Record both demo videos on the live site with the URL bar visible; set them to "anyone with the link"; open the links in an incognito window to check they play without a login request.
6. [ ] Replace every remaining `[FILL...]` in the copies. Search each doc for `FILL`; none may be left.
7. [ ] Run the outside test ([08_Outside_Tester_Handout.md](08_Outside_Tester_Handout.md)) and paste the result into `02_MVP_Access`.
8. [ ] Open the folder in an incognito window as the mentor would; every link opens.
9. [ ] Submit the folder link through the mentor's form. Keep a screenshot of the confirmation.

## Final checks (from the brief)

- [ ] Both demo videos open without requesting access
- [ ] Demo recorded on the deployed product (`https://content-intellignce-startup.vercel.app/`), URL bar visible, every member presents a segment
- [ ] Live link and reviewer login work in a fresh incognito window
- [ ] "Try this" tested by someone outside the team
- [ ] Faculty mentor has read access to the repository (GitHub, Settings, Collaborators; the repo is private)
- [ ] Feature table matches what the demo shows (the demo must not show anything marked Planned as working)
- [ ] Three or more partner confirmations, each with usage evidence for 4 weeks. **Today the team has two partners and the third is missing: say so in the honest-gaps segment and in the usage evidence note rather than counting an account that was not used.**
- [ ] Every partner independent of every team member
- [ ] Feedback log: at least two entries per partner (Umang Derma 3, Eye One Optician 2, One Optics 0), evidence on every Shipped row
- [ ] Pricing document states the exact recurring price (Rs 999 a month) and the objections; quotes are marked as team summaries because the visits were offline
- [ ] Post-mortem fits on one page
- [ ] Folder link submitted by 15 Nov 2026, 11:59 PM IST

## Keep running until 31 March 2027

The live site, the reviewer login, the provider keys and quotas behind them (Gemini, Cloudflare, Shotstack), and the Vercel
and Supabase accounts. Note any key that expires or any free-tier limit before then.
