# Sitare for Local Businesses

For kirana and general stores, pharmacies, cosmetics and beauty shops, salons, gyms, restaurants,
coaching centres, D2C sellers and other local businesses in India. This doc is for selling and
onboarding. It lists what is built and tested, what works only partly, and what is planned.
Engineering details are in `docs/reference/ARCHITECTURE.md`.

> **Note (2026-10-18, merge with `main`):** in this tree the Overview, Analytics, Predict, Competitors, Calendar
> and Strategist modules are off: they live on their own `feature/*` branches ([MVP_SCOPE](../MVP_SCOPE.md)), and
> the demo workspace is read-only for generation. Rows below that mark them ✅ describe those branches. Trends are
> now live (Trends page → *Live trends for your business*, see [TREND_PIPELINE](../reference/TREND_PIPELINE.md)), and
> short videos are available. The verification line below predates the merge.

_Last verified: 2026-10-06. Checks: 101 unit tests (`npm test`) and 62 end-to-end checks
(`node scripts/smoke-demo.mjs <url>`), all passing. The live demo workspace is a clinic. The
business features below are the same code paths with business wording, and are unit-tested for
business workspaces._

## The pitch in one line

**Know your real profit on every item and which wholesaler to buy from. Keep customers coming
back. Post like a big brand, all from your phone.**

The gap we found: a kirana typically earns 8–10% gross margin and buys through 300+ distributors.
The same MRP-₹100 item can cost ₹90 from one distributor and ₹80 from another. Schemes ("10 + 1
free"), cash discounts and credit days make the real cost hard to compare, so most owners pick
on invoice price or habit. Mainstream billing apps record what you bought. None of them tell you
**who you should have bought it from** or **whether an item deserves shelf space**.

| Pain | What we say | Feature |
|---|---|---|
| Thin margins, many wholesalers, confusing schemes | "See your true margin per supplier after scheme, discount and credit, and what switching saves per month." | Stock & Margins |
| Cash stuck in slow stock, stock-outs on best sellers | "Each item is marked Star, Keep, Low margin or Slow mover, with reorder alerts and one-tap WhatsApp orders." | Stock & Margins |
| Customers forget you once quick-commerce arrives | "Send useful tips and offers to each customer's private page, with an assistant that answers them." | Customer assistant |
| No time or skill for social media | "Type a topic and get a finished, branded post with your logo and colours." | Content studio |
| Not sure what's trending or what to stock next | "Your co-worker tells you each week: trends in your trade, products to add, what local rivals do." | Co-worker |

## Plans

| | Starter | Growth | Pro |
|---|---|---|---|
| **Price (list, excl. GST)** | ₹999/mo | ₹2,499/mo | ₹4,999/mo |
| Content studio: branded posts, ideas, trends, calendar | ✅ | ✅ | ✅ |
| Analytics + AI strategist chat | ✅ | ✅ | ✅ |
| Performance predictor, competitor intelligence | — | ✅ | ✅ |
| Business co-worker | — | ✅ | ✅ |
| Customer assistant (tips, offers, private page) | — | ✅ | ✅ |
| **Stock & Margins** | — | ✅ | ✅ |
| Appointments (salons, gyms, services) | — | — | ✅ |

**Recommended entry: Growth for shops** (Stock & Margins is the hook). **Pro for service
businesses** that take bookings (salons, gyms, tutors). Prescriptions are never offered to
non-clinic businesses. Packaging lives in `src/lib/plans.ts`.

## Feature status

Status key: ✅ **Working**: built and tested. 🟡 **Partial**: works, with a stated limit.
🗓 **Planned**: not built yet.

### Stock & Margins (Growth)
| Feature | Status | Notes |
|---|---|---|
| Items with MRP, selling price, stock, monthly sales, expiry | ✅ | |
| Wholesaler quotes: price, scheme (buy X + Y free), cash discount, credit days, minimum order | ✅ | |
| True cost and margin per wholesaler | ✅ | Credit days are valued at 18%/year (the cost of money for a small business). |
| Best supplier per item + "you could save ₹X/month" | ✅ | Skips suppliers whose minimum order ties up more than 6 months of sales. |
| Verdict: Star / Keep / Low margin / Slow mover | ✅ | Thresholds: ≥ 20% margin and ≥ 10 sales/month = Star; < 12% = Low margin. |
| Reorder suggestions + WhatsApp order to each supplier | ✅ | Prefilled message grouped by best supplier. |
| Expiry alerts (≤ 60 days) | ✅ | Nearest expiry per item. |
| Import from billing app / barcode scan | 🗓 | Today: add items by hand. |
| Price trends across many shops (benchmarks) | 🗓 | Needs anonymised, opt-in data from many shops. |
| Supplier directory / ordering marketplace | 🗓 | |

### Business co-worker (Growth)
| Feature | Status | Notes |
|---|---|---|
| Brief built at registration | ✅ | Trends in the trade, pre-packed products worth stocking, competitive moves, weekly plan, post ideas. |
| Curated playbooks for 10 industries | ✅ | Works with no keys. |
| Chat: review requests, what to stock, pricing questions, beating local rivals | ✅ | |
| Live web research with sources | 🟡 | Needs a Tavily or Brave key on the server. |

### Customer assistant (Growth)
| Feature | Status | Notes |
|---|---|---|
| Customer list with recorded consent | ✅ | Withdraw and erase are supported (DPDP). |
| Private customer page with tips, reminders and notes | ✅ | Brand colours; the link can be rotated. |
| AI-drafted tips / offers, reviewed before sending | ✅ | Never invents prices or offers. |
| Send to all or to a tag | ✅ | Consented customers only. |
| 24×7 assistant on the customer page | ✅ | Answers only from your business info and messages, plus your own rules (hours, contact). |
| WhatsApp / SMS / email notification | 🟡 | Prefilled link from your phone. Automatic sending needs the WhatsApp Business API. |
| Loyalty points, referral codes | 🗓 | |

### Appointments (Pro, for service businesses)
| Feature | Status | Notes |
|---|---|---|
| Bookings by day, status, one-tap WhatsApp reminder | ✅ | |
| No-show rate, follow-ups due (e.g. next haircut, membership renewal) | ✅ | |
| Online self-booking | 🗓 | |

### Content studio and analytics (Starter)
| Feature | Status | Notes |
|---|---|---|
| Branded image posts from a topic | ✅ | Uses your product and shop photos first. |
| Claims check | ✅ | Flags "best in town", "guaranteed" and similar claims as warnings. |
| Captions, hashtags, scripts, ideas, calendar | ✅ | |
| AI visuals | 🟡 | Needs a free Cloudflare account; otherwise a brand gradient is used. |
| Analytics, competitor numbers | 🟡 | Demo data until Instagram, Facebook and YouTube are connected. |
| Reels / short video, direct publishing | 🗓 | |

## Demo script (8 minutes)

1. **Stock & Margins:** add "Toothpaste 70 g, MRP 145". Add two quotes: ₹112 cash, and ₹118 with 10+1 free and 30 days' credit. The second wins: show the real cost, the margin and "you could save".
2. Mark stock below the reorder level and tap **Order from <supplier>**. WhatsApp opens with the order typed.
3. **Co-worker:** products worth stocking this season, plus the competitive checklist.
4. **Customers:** add a customer with consent, draft a tip/offer, send it, and open their page on a phone.
5. **AI Generator → Branded post** for this week's offer.
6. **Plan:** Growth unlocks margins and the assistant.

_The demo workspace is a clinic; its stock screen is labelled "Pharmacy Stock". The calculations
are identical for shops. A retail demo dataset is planned._

## Known gaps to state honestly

- Items and quotes are entered by hand; billing-app import and barcode scanning are planned.
- Notifications are a one-tap WhatsApp/SMS from the owner's phone; automatic sending needs the WhatsApp Business API.
- Analytics and competitor numbers come from the demo data until social accounts are connected.
- Online payment for plans is not built yet.
