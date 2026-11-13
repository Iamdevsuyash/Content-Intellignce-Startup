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

`[FILL after the meeting: what surprised you, the objection you were least ready for, how the price or pitch will change. Quote the partner.]`

## 3. Biggest obstacle to conversion from here

`[FILL: pick one (user is not the decision-maker, partners like it but do not depend on it, price expectation far below ours) and state what you will do in November and December, with dates.]`
