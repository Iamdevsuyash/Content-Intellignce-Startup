# Sitare for Clinics

For dental clinics, GP and speciality clinics, physiotherapy and diagnostic centres in India.
This doc is for selling and onboarding. It lists what is built and tested, what works only partly,
and what is planned. Engineering details are in `docs/reference/ARCHITECTURE.md`.

> **Note (2026-10-18, merge with `main`):** in this tree the Overview, Analytics, Predict, Competitors, Calendar
> and Strategist modules are off: they live on their own `feature/*` branches ([MVP_SCOPE](../MVP_SCOPE.md)), and
> the demo workspace is read-only for generation. Rows below that mark them ✅ describe those branches. Trends are
> now live (Trends page → *Live trends for your business*, see [TREND_PIPELINE](../reference/TREND_PIPELINE.md)), and
> short videos are available. The verification line below predates the merge.

_Last verified: 2026-10-06. Checks: 101 unit tests (`npm test`) and 62 end-to-end checks on the
demo clinic (`node scripts/smoke-demo.mjs <url>`), all passing._

## The pitch in one line

**More patients come back, fewer miss appointments, and the clinic posts like a professional brand,
without hiring anyone.**

Problems we lead with:

| Pain | What we say | Feature |
|---|---|---|
| About 1 in 3 OPD appointments are no-shows (32% median in India) | "One tap sends a WhatsApp reminder the day before. Your no-show rate is on screen." | Appointments |
| Follow-ups and recalls are forgotten | "Patients due for review show up every morning, with an Invite button." | Appointments |
| Patients lose prescriptions and call with the same questions | "Each patient gets a private page with their prescription and an assistant that explains it 24×7." | Patient assistant |
| No time to post, and posts look amateur | "Type a topic and get a branded post with your logo, colours and real clinic photos." | Content studio |
| Unsure what to stock at the counter, and expired medicine risks the licence | "See the real margin and best supplier for each item, plus expiry alerts." | Pharmacy Stock |

## Plans

| | Starter | Growth | Pro |
|---|---|---|---|
| **Price (list, excl. GST)** | ₹999/mo | ₹2,499/mo | ₹4,999/mo |
| Content studio: branded posts, ideas, trends, calendar | ✅ | ✅ | ✅ |
| Analytics + AI strategist chat | ✅ | ✅ | ✅ |
| Performance predictor, competitor intelligence | — | ✅ | ✅ |
| Business co-worker (trends, products to stock, weekly plan) | — | ✅ | ✅ |
| Patient assistant + digital prescriptions | — | ✅ | ✅ |
| Appointments, reminders, follow-ups | — | ✅ | ✅ |
| Pharmacy stock: margins, suppliers, expiry | — | — | ✅ |

**Recommended entry: Growth.** It solves no-shows and follow-ups, which pay for the plan within
the first week for most clinics. New sign-ups start on Growth. Packaging lives in
`src/lib/plans.ts`, so it can change without touching feature code.

## Feature status

Status key: ✅ **Working**: built, tested and usable in the demo. 🟡 **Partial**: works, with a
stated limit. 🗓 **Planned**: not built yet.

### Content studio (Starter)
| Feature | Status | Notes |
|---|---|---|
| Branded image post from a topic (1080×1350) | ✅ | Copy → layout → your photo or an AI visual → logo, fonts, colours → quality check. Download PNG. |
| Uses real clinic photos first | ✅ | Upload in Brand Assets; Sitare picks the best fit, or uses the one you choose. |
| Medical-claims check | ✅ | Blocks "guaranteed", "cure", "100%", "painless forever" and similar on clinic posts. Copy is rewritten automatically. |
| Regenerate one part (copy / layout / photo / visual / branding) | ✅ | Each regeneration is a new version; earlier versions are kept. |
| Captions, hashtags, reel scripts, hooks | ✅ | Generator tab. |
| Content ideas, trends, content calendar | ✅ | Live local trends (search, news, weather/air, festivals) on the Trends page; the calendar is on `feature/calendar`. |
| AI visuals | 🟡 | Real images need a free Cloudflare account; without it a brand-coloured gradient is used. |
| Short videos / reels (15–30 s) | 🗓 | Next format on the same pipeline. |
| Direct publishing to Instagram/Facebook | 🗓 | Needs Meta app review. Today: download and post. |

### Analytics & strategy (Starter / Growth)
| Feature | Status | Notes |
|---|---|---|
| Overview, post analytics, best times | 🟡 | Real calculations, but on the demo dataset. Live Instagram/YouTube data needs OAuth (planned). |
| AI strategist chat | ✅ | |
| Performance predictor (Growth) | ✅ | Explainable score. Weights are editorial, not yet learned from outcomes. |
| Competitor intelligence (Growth) | 🟡 | Analysis works. Competitor numbers are synthesised until platform APIs are connected. |

### Business co-worker (Growth)
| Feature | Status | Notes |
|---|---|---|
| Brief built the moment the clinic registers | ✅ | Trends in the speciality, counter products to stock, competitive moves, Mon–Sat plan. |
| Local competitiveness checklist | ✅ | Google Business Profile, reviews, WhatsApp response, recalls, DPDP consent. |
| Chat ("write a review request", "what to stock for monsoon") | ✅ | |
| Live web research with sources | 🟡 | Works with a Tavily or Brave key on the server. Without one it uses curated playbooks. |

### Patient assistant & prescriptions (Growth)
| Feature | Status | Notes |
|---|---|---|
| Patient list with recorded consent | ✅ | Consent is required to add a patient and to message them. Withdraw and erase are supported. |
| Private patient page `/c/<link>` | ✅ | Clinic colours; prescriptions, tips and reminders. Not indexed by search engines. The link can be rotated. |
| Digital prescription | ✅ | Structured items (dose, timing, duration), advice and follow-up. Doctor's name and registration number are required. |
| Care tips ("what to eat in the morning") | ✅ | AI drafts, the clinic reviews and sends. General wellness only: no medicines or doses. |
| Send to all / to a tag (e.g. "diabetes") | ✅ | Consented patients only. |
| 24×7 assistant on the patient page | ✅ | Restates the prescription exactly and never changes doses. Emergencies get a fixed "call 112 / 108" reply without the AI. |
| Notify by WhatsApp / SMS / email | 🟡 | One tap from the clinic's own phone (prefilled link). Fully automatic sending needs the WhatsApp Business API (planned). |
| Digitally signed e-prescription, ABDM | 🗓 | |

### Appointments (Growth)
| Feature | Status | Notes |
|---|---|---|
| Today / upcoming list by day | ✅ | |
| One-tap WhatsApp reminder | ✅ | Marked "Reminded"; consent and phone number are checked. |
| No-show rate (30 days) | ✅ | "Did they come?" prompt for past visits keeps the rate honest. |
| Follow-ups due (with Invite message) | ✅ | Set a follow-up date on a visit. It appears when due, unless a later visit is already booked. |
| Online self-booking for patients | 🗓 | |
| Automatic reminders (no tap) | 🗓 | With the WhatsApp Business API. |

### Pharmacy stock (Pro)
| Feature | Status | Notes |
|---|---|---|
| Real margin per supplier | ✅ | After schemes (10+1), cash discount and credit days. |
| Best supplier, "you could save ₹X/month" | ✅ | Ignores minimum orders that would tie up more than 6 months of stock. |
| Expiry alerts (≤ 60 days) and reorder suggestions | ✅ | |
| WhatsApp order per supplier | ✅ | |
| Batch-wise expiry, billing / POS, GST invoices | 🗓 | Today: nearest expiry per item. |

## Demo script (10 minutes)

1. Open `/demo` (SmileCare Dental Clinic, Varanasi).
2. **Appointments:** show the no-show rate, tap **Remind** to open WhatsApp, then show the follow-up due with **Invite**.
3. **Patients → Priya:** show the prescription, then send a tip ("what to eat in the morning" → Draft → Send).
4. Open Priya's page (`/c/demo-patient-priya`) on a phone. Ask "how often do I use the mouthwash?" and it restates the prescription. Ask "I have chest pain" and it gives the emergency reply.
5. **AI Generator → Branded post:** "Why gums bleed while brushing" produces a finished post in about 10 seconds.
6. **Co-worker:** show the trends, products to stock and this week's plan.
7. **Pharmacy Stock:** toothpaste is cheapest on invoice from one supplier but cheapest *really* from another; show "you could save" and the expiry alert.
8. **Plan:** show the three tiers.

## Compliance talking points

- **DPDP Act 2023 / Rules 2025:** consent is recorded before any patient message. Patients can withdraw, and deleting a patient erases their data. Private notes never appear on the patient's page. Access is limited to workspace members (database row-level security).
- **Telemedicine and medical ethics:** only a registered practitioner's prescription can be sent; the registration number is mandatory. The assistant is clearly "not a doctor", never diagnoses, and never changes medicines.
- **Advertising:** posts are checked for prohibited claims before delivery.

## Known gaps to state honestly

- Analytics and competitor numbers come from the demo data until Instagram, Facebook and YouTube are connected.
- Messages reach patients through their private link, plus a WhatsApp tap from the clinic's phone. Fully automatic WhatsApp needs the Business API.
- Online payment for plans is not built yet: switching plans takes effect immediately, and billing has to be arranged separately for now.
