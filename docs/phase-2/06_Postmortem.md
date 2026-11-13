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

`[FILL: anything else a partner asked for]`

## 2. What did you learn from the pricing conversation?

Two conversations, two different answers (reported by the team, 13 Nov 2026):

- **Eye1Opticians agreed to pay ₹999 a month** and to use the app to generate their own content, after the team showed them how to use it. Payment is not yet collected `[FILL: confirm]`; start date `[FILL]`.
- **Umang Derma declined to pay for now.** They already pay another agency to run their social media, Google reviews, Meta ads and campaigns, which the product does not cover. They will review content the product generates but do not want to operate it; they want the team to create the content for them.

What it teaches: a small shop with no existing provider buys the tool; a clinic with an agency wants a managed service and compares us with the agency's whole scope, not with a posting tool. `[FILL: what surprised you, the objection you were least ready for, how price or pitch changes, and a quote from each partner.]`

## 3. Biggest obstacle to conversion from here

Proposed, for the team to confirm: **partners like it but do not depend on it** (Umang Derma will look at what we make but will not operate the product, and keeps its agency). A second candidate is that the buyer wants a service, not a tool. `[FILL: your choice, and what you will do in November and December, with dates: for example, whether to offer a done-for-you plan, how to get Eye1Opticians to use it weekly, and what to build to cover reviews or ads.]`
