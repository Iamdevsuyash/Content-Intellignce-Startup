# MVP access

| | |
|---|---|
| Live link | https://content-intellignce-startup.vercel.app/ (opens for anyone without a Vercel login: checked 13 Nov 2026; do not use `nexoralabs-nexoralabsai.vercel.app`, which redirects visitors to a Vercel sign-in, nor the team guide's spelling `content-intelligncne-startup`, which does not exist) |
| Test login | Given in the Drive copy of this document (credentials are not stored in the repo). A dedicated reviewer account for our own business, never a partner's login. Must work in a fresh incognito window. |
| Repository | https://github.com/Iamdevsuyash/Content-Intellignce-Startup.git, read access for the faculty mentor: not given yet, to be done before submission |
| Kept running until | 31 March 2027 (product, test login, and the provider keys and quotas behind them) |

The test account should look like a real partner's: a completed business profile (name, city, services, tone,
colours, logo), a few uploaded brand photos, and at least one finished post and video in "Your posts". Build it by
signing up normally on the deployed product and generating real content, not by writing rows into the database.
Note: the public **Try Demo** workspace is read-only and cannot generate, so it is not a substitute.

## "Try this": three tasks, under 10 minutes

| # | Task | Expected result |
|---|---|---|
| 1 | Sign in, open **Content Ideas**, choose one idea and tap **Make post**. Wait for it to finish. | A branded 1080x1350 image post with the business's logo, colours and contact strip, plus a quality-check result. It appears under "Your posts". |
| 2 | On that post, change one line of the caption or text and regenerate. | A new version of the post with the edit. The original version is still there; the picture was not redrawn when only the words changed. |
| 3 | Open **Customer Follow-ups** (`/retention`), add a patient with a name, a WhatsApp number and a follow-up date of today, then open the **Today** tab and tap **Open in WhatsApp**. | The patient is listed under Today as a follow-up; the message opens in WhatsApp (wa.me link) prefilled in English or Hindi and can be edited first. Nothing is sent automatically, and the patient leaves the list for a few days afterwards. |

Optional fourth task if the video renderer is enabled on the deployment: from an idea choose **Make video**.
Expected: a 15 to 30 s vertical video with subtitles and a closing brand card (about 1 to 3 minutes; the
voiceover may be unavailable once the day's free quota is used).

**Outside test (summary of the tester's review as relayed by the team; not a transcript).** Tested by a friend of the team who is not on it and has no
role in the product, on the team-owned test workspace "Umang Dental Clinlic", which is a fake business and not a design partner. Reported to the team on 13 Nov 2026 (the exact test date was not recorded).
They used it for a good while, making posts and videos. Their review: post and video generation is good, with appropriate captions and hashtags;
generation takes time, but being able to edit or regenerate just one part of a video is a strength. They hope image quality improves with paid
models instead of the free ones, and would like more formats: reels whose scenes are created with AI, and carousel posts. No bugs were reported in
the review we received. Whether they finished each of the three tasks alone, and where they hesitated, was not recorded.
The reviewer test login above is a different, dedicated account, not the workspace the tester used; the team has also run the three tasks on the reviewer account itself on `[FILL: date]`.
Expected times and results above are drawn from `docs/guides/USER_GUIDE.md`; confirm them against the deployed build.
