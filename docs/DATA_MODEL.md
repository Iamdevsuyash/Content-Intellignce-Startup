# Data model

Two representations exist and are kept in sync:

- **Domain types** in `src/lib/types.ts` — what the UI, analytics and AI services use.
- **Prisma schema** in `prisma/schema.prisma` — how the same entities are stored in PostgreSQL. `src/lib/data/prisma-repository.ts` maps between them.

## Entities

### Workspace
One brand/account. `id`, `name`, `industry` (see Industry list), `location`, `description`, `handle`, `followers`, `platforms[]`, `timezone`.

**Brand profile** (`Workspace.brand` in the domain type, flat columns in PostgreSQL): `services[]`, `targetAudience`, `usp`, `goals[]`, `tone`, `language`, `colors[]` (hex, primary first; column `brandColors`), `headingFont`, `bodyFont` (from `BRAND_FONTS`), `guidelines` (column `brandGuidelines`), `logoAssetId`. Defaults come from `DEFAULT_BRAND`. Edited in Settings → Business & brand (owners only) and injected into every AI prompt via `summarizeContext`. A separate `BrandProfile` table is deferred until brands need versioning or multiple kits.

### Asset
A business-owned or generated media file. `type` (logo · photo · product · team · video · marketing · generated), `source` (upload · generated · stock), `storagePath` (key in the storage backend, not a URL), `mimeType`, `width?`, `height?`, `bytes`, `description`, `tags[]`, `attribution?` (required credit for stock), `usageCount`, `lastUsedAt?`. Embeddings are deferred.

### ContentGeneration
One run of the content generation pipeline. `format` (`image_post` for the MVP), `input` (JSON: `topic`, `platform`, `tone?`, `notes?`, `assetIds?`), `status` (queued · running · completed · failed), `currentStage`, `stages` (JSON map keyed by stage: `status`, `output`, `provider`, `model`, `costUsd`, `latencyMs`, `attempts`, `error?`, timestamps), `outputAssetId` (the final rendered Asset), `costUsd` (total), `version` and `parentId` (regenerations create a new version linked to its parent), `createdById`, `completedAt`.

Stages run in order: `script → storyboard → asset_selection → image_generation → composition → quality_check` (`GENERATION_STAGES`).

### Plans
`Workspace.plan` (`starter` / `growth` / `pro`, default `starter`; new sign-ups get `growth`; existing workspaces were migrated to `growth`). Feature access is computed in `src/lib/plans.ts` from the plan and the segment (clinic for `healthcare-*` industries, else business).

### Product and SupplierQuote
Items the business sells (`mrp`, `sellingPrice`, `stock`, `reorderLevel`, `monthlySales`, nearest `expiryDate`) and wholesaler quotes per item (`costPrice`, `schemeBuy`/`schemeFree`, `discountPct`, `creditDays`, `minOrderQty`). Margins and verdicts are computed on read by `src/lib/stock/margins.ts`, never stored.

### Appointment
Per customer: `startsAt`, `durationMin`, `service`, `status` (`booked`, `confirmed`, `completed`, `no-show`, `cancelled`), `remindedAt`, `followUpOn`. Deleting a customer deletes their appointments.

### CoworkerBrief
The Business Co-worker's brief per workspace (newest first): `status` (`generating`/`ready`/`failed`), `content` (validated by `coworkerBriefContentSchema`: summary, trends, products, moves, weeklyPlan, contentIdeas, customerTipIdeas), `sources` (web results), `provider`.

### TrendScan
One run of the live trend pipeline per workspace (newest first): `status` (`running`/`ready`/`failed`), `location` at scan time, `content` (`TrendScanContent` from `@/lib/trend-intel`: resolved location, per-source reports, ranked trends with safety and relevance, business matches, summary), `provider`, `error`. The in-memory repository keeps the last five per workspace.

### Customer and CustomerMessage
A business's customers or patients: contact details, private `notes` and `tags` (never shown in the portal), `consentAt`/`consentNote` (null = no consent, sending blocked), unique secret `accessToken` for the portal, `lastSeenAt`. Messages: `kind` (`tip`, `reminder`, `note`, `prescription`, `chat`), `sender` (`business`, `customer`, `assistant`), `title`, `body`, `data` (a `PrescriptionData` for prescriptions), `readAt`. Deleting a customer cascades to their messages.

### AssistantSettings
One row per workspace (defaults when absent): `enabled`, `name`, `greeting`, `instructions` for the customer-facing assistant.

### Post
A published piece of content.

| Field | Type | Notes |
|---|---|---|
| `platform` | instagram · facebook · youtube · linkedin | |
| `format` | reel · carousel · image · story · video · text | |
| `category` | educational · promotional · behind-the-scenes · testimonial · myth-busting · before-after · faq · trend · community | Drives audience-interest scoring |
| `publishedAt`, `hour` | ISO datetime, 0–23 | `hour` is the local posting hour used for timing analysis |
| `reach`, `impressions`, `likes`, `comments`, `shares`, `saves`, `views?` | integers | Core metrics that map to Instagram Graph API insights |
| `engagementRate` | % | (likes+comments+shares+saves) / reach × 100 |
| `performanceScore` | 0–100 | 40% log-scaled reach, 40% engagement rate, 20% save rate |
| `hookStrength` | 0–100 | Editorial hook rating used by the demo generator |
| `thumbnailColor`, `thumbnailEmoji` | | Generated thumbnails (no media is fetched in the MVP) |

### DailyMetric
One row per workspace per day: `date`, `reach`, `impressions`, `engagement`, `followers`, `followerDelta`, `posts`, `profileVisits`. Unique on `(workspaceId, date)`.

### Trend
`name`, `type` (topic · hashtag · format · industry · seasonal), `description`, `trendScore`, `growthRate` (% week over week), `competition`, `industryRelevance`, `opportunityScore`, `label` (Rising · Growing · Exploding · Early Opportunity), `volume`, `history[12]`, `platforms[]`, `peakWindow?`, `contentIdeas[]`, `relatedHashtags[]`. Trends may be global (`workspaceId = null`) or workspace-specific.

Derivations: `opportunityScore = 0.30·trendScore + 0.25·min(growth/90,1)·100 + 0.20·(100−competition) + 0.25·industryRelevance`. Label rules are in `src/lib/demo/seed.ts` (`labelFor`).

### Competitor and CompetitorPost
`name`, `handle`, `platform`, `location`, `followers`, `followerHistory[26]` (weekly), `postsPerWeek`, `avgEngagementRate`, `avgReach`, `topTopics[]`, `formatMix` (JSON, % per format), `categoryMix` (JSON), `trendAdoption` 0–100, `color`, `addedAt`, and `recentPosts[]` (title, format, category, platform, publishedAt, likes, comments, shares, reach, engagementRate).

### CalendarItem
`title`, `date` (YYYY-MM-DD), `time?` (HH:mm), `platform`, `format`, `category`, `status` (idea → draft → ready → scheduled → published), `notes?`, `predictedScore?`, `source` (manual · ai · trend).

### ChatMessage
Reserved for persisting Strategist conversations server-side (`role`, `content`, `createdAt`). The MVP keeps chat in the browser; the table exists for the upgrade.

## Reference lists

| List | Values |
|---|---|
| Platforms | instagram, facebook, youtube, linkedin |
| Formats | reel, carousel, image, story, video, text |
| Categories | educational, promotional, behind-the-scenes, testimonial, myth-busting, before-after, faq, trend, community |
| Industries | healthcare-dental, healthcare-clinic, fitness, beauty, real-estate, education, restaurant, personal-brand, ecommerce, finance |
| Tones | professional, friendly, educational, witty, inspiring, urgent |
| Calendar statuses | idea, draft, ready, scheduled, published |
| Trend labels | Rising, Growing, Exploding, Early Opportunity |

Display metadata (labels, colours) for these lives next to the types: `PLATFORM_META`, `FORMAT_META`, `CATEGORY_META`, `STATUS_META`.

## Demo dataset

Generated by `src/lib/demo/seed.ts` from fixed seeds and a fixed "today" (`DEMO_TODAY = 2026-09-03`), so every machine sees identical numbers.

| Set | Size | How it is built |
|---|---|---|
| Posts | 50 | Curated titles/categories for a dental clinic; reach = platform base × category multiplier × format multiplier × hook factor × hour multiplier × account growth × noise, with occasional viral outliers |
| Daily metrics | 183 days | Baseline with weekend lift and organic growth, plus spikes from posts and 3-day spill-over; follower series calibrated to end at 18,420 |
| Trends | 12 | Hand-written trends spanning all five types with computed labels/opportunity and synthetic 12-week curves |
| Competitors | 5 | Varanasi clinics with distinct strategies (volume/offers, education, trends, YouTube explainers, promotions) |
| Calendar | 15 upcoming + last 45 days published | Covers every status and every source |

Invariants are checked by `tests/demo-data.test.ts`.

## Repository interface

`src/lib/data/repository.ts` defines the contract both storage backends implement:

```
getWorkspace · listPosts · getPost · listMetrics · listTrends
listCompetitors · addCompetitor · removeCompetitor
listCalendar · upsertCalendarItem · upsertCalendarItems · deleteCalendarItem
upsertUser · getUser · createWorkspace · updateWorkspace · getUserWorkspaces · getUserMembership
listAssets · getAsset · createAsset · updateAsset · deleteAsset · markAssetsUsed
createGeneration · getGeneration · listGenerations · updateGeneration
```

Asset and generation methods are always scoped by `workspaceId`; an id from another workspace behaves as not found. Both tables have RLS policies matching the other workspace-scoped tables.

`getRepository()` in `src/lib/data/index.ts` returns the Prisma implementation when `DATABASE_URL` is set and a `SELECT 1` succeeds, otherwise the static implementation. The choice is cached per process.

## Prisma workflow

```bash
npm run db:generate   # regenerate the client after editing schema.prisma
npm run db:push       # sync schema to the database without migrations (dev)
npm run db:migrate    # create/apply a migration (recommended for shared DBs)
npm run db:seed       # load the demo dataset (idempotent for the demo workspace)
npm run db:studio     # browse data
```

Prisma 7 with the `@prisma/adapter-pg` driver adapter; the connection string is provided by `prisma.config.ts` (CLI) and `src/lib/data/prisma-client.ts` (runtime).
