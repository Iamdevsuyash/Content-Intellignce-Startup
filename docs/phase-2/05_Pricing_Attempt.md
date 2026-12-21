# Pricing attempt

**Status: conversations held in person with the owners of Eye1Opticians and Umang Derma (reported by the team on 13 Nov 2026).
The visits were offline: no exact dates were written down (both conversations were around 26 Oct 2026), no recording, no notes, and no exact quotes were kept. Where a
section would normally quote the partner, it gives a paraphrase and says so. Both owners can be called to confirm. Anything
the team did not say is still `[FILL]`; nothing is invented.** A pricing attempt counts only if the team names a **specific recurring rupee price** to a person who can approve spending and asks
them to pay it. "Would you pay?" does not count. One-time fees do not count. Aim to try with all three partners.

## Before the meeting

- [ ] Meet the decision-maker (owner, principal, manager), not only the daily user
- [ ] Decide who leads and who takes notes; ask permission before recording
- [ ] Fill the worksheet below from the partner's own numbers, not guesses
- [ ] Prepare the price, billing model and what is included

### Cost-of-the-problem worksheet (per partner)

| Question | Their answer |
|---|---|
| Who makes their posts today, and what do they pay (freelancer, agency, staff time)? | Umang Derma: pays another agency that manages its social media, Google reviews, Meta ads and campaigns, about ₹8,000 a month (approximate, as told by the owner). Eye1Opticians: Not recorded (offline visit) |
| Hours per week spent on posts or customer follow-ups | Not recorded (offline visit) |
| Posts per week now, and how many with Sitare | Not recorded (offline visit) |
| Follow-ups or recalls missed per month, and the value of one returning patient or customer | Not recorded (offline visit) |
| What they pay for similar tools (Canva Pro, WhatsApp tools, billing apps) | Not recorded (offline visit) |

### Candidate price (decide as a team, then confirm it is what you ask)

The list prices already in the repo are the starting anchor: `src/lib/plans.ts` and `docs/sales/*` set Starter at
**₹999/month**, Growth ₹2,499 and Pro ₹4,999 (excl. GST). Those tiers were built around modules that are off in
the current MVP (`plans` flag off), so they need re-fitting before use. Suggested single offer to test:

> ₹999 per month per clinic or shop, billed monthly, includes: branded posts and short videos
> (`[FILL: monthly cap]`), local-trend Content Ideas, Customer Follow-ups. Cancel any month.

Derive the number as: `[FILL: monthly cost of the problem]` x a fraction the partner would accept, checked against
what they pay for alternatives. Note that no payment integration exists, so "pay" in this attempt means agreeing
to a price and a start date, collected by hand (UPI or invoice). Say this honestly.

## Document structure (2 to 3 pages, fill after the meeting)

### Eye1Opticians (Jay Tiwari, owner per the partner table)

1. **Who and when:** spoke with the owner, who controls the budget. Date: around 26 Oct 2026 (approximate, from the team's memory; not written down at the time), in person, duration `[FILL]`; all four team members were present.
2. **Context:** the team showed the owner how to use the platform and what else it does. Since then they have not been able to use it consistently over time. Hours saved and posts per week: not measured.
3. **The ask:** **₹999 per month**, recurring. Billing is not set up yet (nothing has been invoiced or paid) billing starts next month (December 2026) and will be collected by hand `[FILL: UPI or invoice]`; inclusions `[FILL: monthly cap on posts and videos]`, how the number was derived `[FILL: from the repo's Starter list price of ₹999, or from their numbers]`.
4. **Their response:** willing to pay ₹999 even on our free-tier models (pictures and text), and agreed to use the app to generate their content for next month. They are not sure they will pay on a recurring monthly basis. Exact words were not kept (paraphrase). In writing (email, 14 Nov 2026, translated from Hindi): "I used your product and found the experience quite good. I liked the functionality and usefulness of your product. For now I am considering it, and I plan to buy it going forward. I think it could prove quite useful for my business." The email does not state a price or a start date.
5. **Objections:** none reported by the team. They could not use it consistently so far, and agreed to continue into next month. `[FILL: the reason they could not use it consistently, if known]`
6. **Outcome and next step:** they agreed to continue into next month and said they will pay for next month. No money has been collected yet; the owner said they will pay for next month (December 2026). There is no payment integration in the product, so this is an agreement collected by hand.
7. **Learnings:** the owner will pay but usage has not yet become a habit, so the real risk is not price but consistent use. `[FILL: what stopped them using it]`.
8. **Evidence:** his email of 14 Nov 2026 (screenshot with the sender address visible; it endorses the product but does not state the price). The visit itself was offline and has no recording or notes; the owner can be called to confirm the price and the agreement.

### Umang Derma (Shipra Agrawal, owner per the partner table)

1. **Who and when:** spoke with the owner, who controls the budget. Date: around 26 Oct 2026 (approximate, from the team's memory; not written down at the time), in person, duration `[FILL]`; all four team members were present.
2. **Context:** they already pay another agency about ₹8,000 a month to manage their social media, Google reviews, Meta ads and campaigns. Sitare does not cover reviews, ads or campaign management today.
3. **The ask:** the team asked for **₹999 per month**, recurring. Billing is not set up; inclusions `[FILL]`.
4. **Their response:** declined. In her own words (email, 14 Nov 2026, spelling kept): "The price and customisations were good and i really liked the reels and images the platform created based on my branch." and "However because i needed one single agency to manage all my social media google and ads, which you donot provide at the moment, therefore i wont be able to proceed ahead". At the offline visit she also said she already pays another agency about ₹8,000 a month (paraphrase).
5. **Objections:** below.
6. **Outcome and next step:** declined in writing on 14 Nov 2026, so no payment and no trial. At the visit she had said she would review content we make but did not want to operate the product herself. Next step: ask her one question, which part of the agency's scope (Google reviews, ads) matters most, to decide what to build next; otherwise treat her as not continuing.
7. **Learnings:** what they want is a managed service (done for you), not a tool they operate. The real competitor is the existing agency (about eight times our price, with a wider scope: reviews, ads, campaigns), not another posting tool.
8. **Evidence:** the owner's email of 14 Nov 2026 (screenshot with the sender address visible, in the partner folder). The visit itself was offline and has no recording or notes; the owner can be called to confirm.

| Objection (paraphrased; exact words not kept) | What you said | Resolved? | What it tells you |
|---|---|---|---|
| "i needed one single agency to manage all my social media google and ads, which you donot provide at the moment" (email, 14 Nov); at the visit she also said she pays an agency about ₹8,000 a month | Not recorded (offline visit) | No: she will not proceed | The product covers only part of the agency's scope; they will not pay for a partial replacement, and ₹999 is not the barrier |
| Does not want to use the product herself; wants the team to create the content | Not recorded (offline visit) | Open | Wants a service, not a tool; the team currently creates content for her account on her behalf |

### Follow-up messages (send, then record the date and keep a screenshot as evidence)

Eye1Opticians:

> Hello, thank you for meeting us around 26 October. To confirm what we discussed: Sitare at Rs 999 per month, and you will pay for next month. Please reply "confirmed" if this is correct. Thank you.

Umang Derma:

> Hello, thank you for meeting us around 26 October. To confirm: we offered Sitare at Rs 999 per month; you will not take it for now because the agency covers your social media, Google reviews and ads, but you are happy for us to create content and share it for your review. Please reply to confirm or correct. Thank you.

Sent on: `[FILL: date, and who sent it]`. Reply from each owner: `[FILL: attach screenshot with the number visible]`.

## Likely objections to prepare for (hypotheses, not findings)

- "I can post myself or use Canva for free": prepare what a finished, on-brand, rule-checked post saves in hours.
- "My patients do not use WhatsApp for this" or "I do not trust AI posting for a medical practice": prepare the clinic-rule warnings and that the owner approves everything.
- "It is too much per month": prepare a smaller starter plan or a per-post framing.
- "Let me ask my partner or accountant": prepare to meet both next time.
