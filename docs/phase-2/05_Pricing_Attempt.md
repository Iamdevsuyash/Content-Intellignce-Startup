# Pricing attempt

**Status: conversations held with Eye1Opticians and Umang Derma (reported by the team on 13 Nov 2026). Sections 1 to 8
below record what the team told me; every detail they did not give (dates, who was present, quotes, figures) is still
`[FILL]`. Nothing is invented.** A pricing attempt counts only if the team names a **specific recurring rupee price** to a person who can approve spending and asks
them to pay it. "Would you pay?" does not count. One-time fees do not count. Aim to try with all three partners.

## Before the meeting

- [ ] Meet the decision-maker (owner, principal, manager), not only the daily user
- [ ] Decide who leads and who takes notes; ask permission before recording
- [ ] Fill the worksheet below from the partner's own numbers, not guesses
- [ ] Prepare the price, billing model and what is included

### Cost-of-the-problem worksheet (per partner)

| Question | Their answer |
|---|---|
| Who makes their posts today, and what do they pay (freelancer, agency, staff time)? | Umang Derma: pays another agency that manages its social media, Google reviews, Meta ads and campaigns; fee `[FILL: ₹ per month]`. Eye1Opticians: `[FILL]` |
| Hours per week spent on posts or customer follow-ups | `[FILL]` |
| Posts per week now, and how many with Sitare | `[FILL]` |
| Follow-ups or recalls missed per month, and the value of one returning patient or customer | `[FILL]` |
| What they pay for similar tools (Canva Pro, WhatsApp tools, billing apps) | `[FILL]` |

### Candidate price (decide as a team, then confirm it is what you ask)

The list prices already in the repo are the starting anchor: `src/lib/plans.ts` and `docs/sales/*` set Starter at
**₹999/month**, Growth ₹2,499 and Pro ₹4,999 (excl. GST). Those tiers were built around modules that are off in
the current MVP (`plans` flag off), so they need re-fitting before use. Suggested single offer to test:

> ₹`[FILL]` per month per `[clinic / branch]`, billed monthly, includes: branded posts and short videos
> (`[FILL: monthly cap]`), local-trend Content Ideas, Customer Follow-ups. Cancel any month.

Derive the number as: `[FILL: monthly cost of the problem]` x a fraction the partner would accept, checked against
what they pay for alternatives. Note that no payment integration exists, so "pay" in this attempt means agreeing
to a price and a start date, collected by hand (UPI or invoice). Say this honestly.

## Document structure (2 to 3 pages, fill after the meeting)

### Eye1Opticians (Jay Tiwari, owner per the partner table)

1. **Who and when:** Eye1Opticians; person `[FILL: name and role; owner?]`, controls the budget `[FILL: yes/no]`; date `[FILL]`, `[FILL: in person or phone]`, `[FILL: duration]`, team members present `[FILL]`.
2. **Context:** the team showed them how to use the platform and what it does; they agreed to use it to generate their content. Hours saved, posts per week and the cost of their current approach: `[FILL: numbers]`.
3. **The ask:** **₹999 per month**, recurring. Billing model `[FILL: monthly, collected how: UPI or invoice]`, inclusions `[FILL: monthly cap on posts and videos]`, how the number was derived `[FILL: from the repo's Starter list price of ₹999, or from their numbers]`.
4. **Their response:** agreed to pay ₹999 a month and to use the app for generating their content. First reaction in their words: `[FILL: quote]`.
5. **Objections:** `[FILL: any raised, in their words; if none, write that]`.
6. **Outcome and next step:** agreed to the price and to use the product. Start date `[FILL]`, first payment date `[FILL]`, how and whether any money has been collected `[FILL: do not say paid unless it was]`. There is no payment integration in the product, so this is an agreement collected by hand.
7. **Learnings:** `[FILL: what they cared about most, what changes in price, packaging or pitch]`.
8. **Evidence:** recording or notes `[FILL]`, follow-up message sent `[FILL]`.

### Umang Derma (Shipra Agrawal, owner per the partner table)

1. **Who and when:** Umang Derma; person `[FILL: name and role]`, controls the budget `[FILL: yes/no]`; date `[FILL]`, `[FILL: in person or phone]`, `[FILL: duration]`, team members present `[FILL]`.
2. **Context:** they already pay another agency to manage their social media, Google reviews, Meta ads and campaigns. Sitare does not cover reviews, ads or campaign management today.
3. **The ask:** price named to them `[FILL: confirm ₹999 per month was stated; the attempt counts only if a specific recurring price was asked]`, billing model `[FILL]`, inclusions `[FILL]`.
4. **Their response:** declined to pay for now. In their words: `[FILL: quote]`.
5. **Objections:** below.
6. **Outcome and next step:** no payment for now. They agreed to review the content Sitare generates, but will not use the product themselves; they want the team to create the content for them. Next step with a date: `[FILL]`.
7. **Learnings:** what they want is a managed service (done for you), not a tool they operate; the real competitor is their existing agency, whose scope (reviews, ads, campaigns) the product does not match. See the post-mortem.
8. **Evidence:** recording or notes `[FILL]`, follow-up message sent `[FILL]`.

| Objection (their words) | What you said | Resolved? | What it tells you |
|---|---|---|---|
| `[FILL: quote]` Already paying an agency for social media, Google reviews, Meta ads and campaigns | `[FILL]` | No, not for now | The product covers part of the agency's scope; they will not pay for a partial replacement |
| `[FILL: quote]` Do not want to use it themselves; want us to create the content | `[FILL]` | Open | Wants a service, not a tool; note that content for them is currently made by the team on their behalf |

## Likely objections to prepare for (hypotheses, not findings)

- "I can post myself or use Canva for free": prepare what a finished, on-brand, rule-checked post saves in hours.
- "My patients do not use WhatsApp for this" or "I do not trust AI posting for a medical practice": prepare the clinic-rule warnings and that the owner approves everything.
- "It is too much per month": prepare a smaller starter plan or a per-post framing.
- "Let me ask my partner or accountant": prepare to meet both next time.
