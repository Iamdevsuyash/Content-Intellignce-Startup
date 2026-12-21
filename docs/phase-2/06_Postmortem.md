# Phase 2 post-mortem (one page, whole team)

Substantive means names, numbers, quotes and dates. This is an outline: the team writes the final text after
partner contact. Items under 1 are known from the repo; everything else needs real facts.

## 1. What can the product still not do that design partners want?

Name each request, which partner asked, and why it is not built.

Known gaps already documented in `docs/reference/LIMITATIONS.md` (confirm which a partner actually asked for):

- Sending WhatsApp messages automatically (Campaigns and API Follow-ups): built, never run against a live WhatsApp Business account; needs Meta/provider setup and approved templates.
- Posting directly to Instagram or YouTube: built behind a flag, unproven; needs Meta App Review and Google verification.
- Payments and billing: no integration.
- Hindi text reviewed by a native speaker: not done.
- Steady daily volume: free-tier AI quotas cap posts and narrated videos per day.

Requests from the feedback log (partner names to be filled from the log; the dates are known):

- 20 Oct, Umang Derma (Shipra Agrawal, owner): a fully automated system that makes posts for her social accounts with her own face (she records the video from our script), and manages her Facebook Meta Business Suite, campaigns and Google reviews. Not built: we cover ideas, creation, own-footage editing and follow-ups; posting to Meta is built but off and unproven, and there is no Google reviews or ad-campaign management. Planned: evaluating integrations.
- 20 Oct, Umang Derma (Shipra Agrawal, owner): a side-by-side preview while a generation runs, because the wait loses their attention. In progress.
- 23 Oct, Eye One Optician (Jay Tiwari, owner): trends in Hinglish, not English. Shipped 12 Nov 2026 (PR #28).

From an outside tester (a friend of the team, not a design partner, so not in the partner feedback log): reels whose scenes are created with AI, carousel posts, and better pictures than the free image models give. Not built: videos are made from pictures with motion, text and voiceover, "Make post" produces a single image, and pictures use free-tier models. Generation takes time; the tester liked that a single part of a video can be edited or regenerated.

No other partner request is logged.

## 2. What did you learn from the pricing conversation?

Two conversations, two different answers (reported by the team, 13 Nov 2026):

- **Eye1Opticians agreed to pay ₹999** for next month and to keep using the app to generate their own content, but they are not sure they will pay on a recurring monthly basis, and they had not been able to use it consistently over time. No money has been collected yet; they said they will pay for next month (December 2026). In his email of 14 Nov he wrote that he used the product and liked it, is considering it and plans to buy it going forward; it does not state a price.
- **Umang Derma declined in writing (email, 14 Nov 2026).** In her words: "The price and customisations were good and i really liked the reels and images the platform created based on my branch." but "However because i needed one single agency to manage all my social media google and ads, which you donot provide at the moment, therefore i wont be able to proceed ahead". She also told us at the visit that she pays another agency about ₹8,000 a month for social media, Google reviews, Meta ads and campaigns. The price and the product were not the problem; the scope was.

What it teaches: a small shop agrees to pay but has not made it a habit (the risk is consistent use, not price); a clinic with an agency wants a managed service and compares us with the agency's whole scope, not with a posting tool.

How the price and pitch change: ₹999 was not the barrier for either owner (Eye1 accepted it for one month; Umang Derma's agency costs about eight times as much). Scope and habit were. Pitch changes from "a tool that makes your posts" to "content made for you, reviewed by you" for clinics that already outsource, and to a weekly routine with a check-in for shops that do it themselves. Exact quotes were not kept (offline visits), so these are paraphrases. What surprised the team: Eye1 was willing to pay ₹999 even though the product runs on free-tier models for pictures and text, but it is unsure about paying every month. The open question for November and December is whether anyone pays on a recurring basis, not whether they accept the price once.

## 3. Biggest obstacle to conversion from here

**Partners like it but do not depend on it.** Umang Derma liked the output and the price but needs one agency for everything and has declined in writing; Eye1Opticians will pay but has not made it a habit. A paying customer who does not use it will not renew.

Plan (proposed dates; the team confirms before submitting):

| By | What | Measure |
|---|---|---|
| 15 Nov | Send the written confirmations to both owners and keep the replies | Two WhatsApp replies on file |
| 20 Nov | Ask Eye1Opticians what stopped them using it; collect their first ₹999 by UPI or invoice; start a weekly 15-minute check-in | Payment received; reason noted |
| 20 Nov | Ask Dr. Agrawal one question: which part of the agency's scope matters most (Google reviews, ads); decide what to build next from the answer. No trial: she has declined | Her answer, and a yes or no on building Google review replies |
| 15 Dec | Review. Eye1: posts made in at least 3 of 4 weeks, second month paid. Umang: decide a done-for-you price or stop | Counts from `/usage`; the price decision written down |
| 31 Dec | Decide whether to build Google review replies (the cheapest piece of the agency's scope to cover). Ads and campaigns stay out | A yes or no with the reason |
