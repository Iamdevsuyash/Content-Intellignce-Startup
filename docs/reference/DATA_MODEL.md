# Data model

Two representations exist and are kept in sync:

- **Domain types** in `src/lib/types.ts` — what the UI, analytics and AI services use.
- **Prisma schema** in `prisma/schema/` (one file per lane, see [TEAM.md](../TEAM.md): `base`, `business`, `generation`, `distribution`, `intelligence`, and `operations` for customers, the customer assistant, stock and appointments) — how the same entities are stored in PostgreSQL. `src/lib/data/prisma-repository.ts` maps between them.

## Entities

### Workspace
One brand/account. `id`, `name`, `industry` (see Industry list), `location`, `description`, `handle`, `followers`, `platforms[]`, `timezone`.

**Brand profile** (`Workspace.brand` in the domain type, flat columns in PostgreSQL): `services[]`, `targetAudience`, `usp`, `goals[]`, `tone`, `voice` (column `ttsVoice`; a TTS voice name, empty = choose by tone), `musicEnabled` (background music on or off), `language`, `colors[]` (hex, primary first; column `brandColors`), `headingFont`, `bodyFont` (from `BRAND_FONTS`), `guidelines` (column `brandGuidelines`), `logoAssetId`. Defaults come from `DEFAULT_BRAND`. Edited in Settings → Business & brand (owners only) and injected into every AI prompt via `summarizeContext`. A separate `BrandProfile` table is deferred until brands need versioning or multiple kits.

**Business details** (`Workspace.details`, one validated `Json` column, default `{}`; migration `20261012150000_add_workspace_details`): `specialties[]`, `contact` (phone, whatsapp, email, website, mapsUrl), `address` (line, locality, city, state, pincode), `hours[]` (days + open/close, 24 h), `customerLanguages[]` (`en` | `hi`), `team[]` (doctors: name, role, qualification, registrationNo, showOnPosts), `compliance` (`ruleset` `none` | `nmc-india`, `aiMark`, `doctorFooter`) and `onboarding` (`step`, `completedAt`; step 0 = a workspace from before onboarding existed, counted as set up). Parsed leniently on read (`normalizeDetails` falls back to defaults rather than failing) and merged on update (`mergeDetails`: lists replace, the small records merge). One column rather than tables because nothing queries inside it; split it when something needs to (for example listing doctors across workspaces). `BrandProfile.language` still stores a name (`"English"`, `"Hindi"`); `contentLanguageOf` maps it to a code. `GenerationInput.language` overrides it for one post. `GenerationInput.trend` (a `TrendBrief` snapshot: trend id, name, angle, hashtags, solemn) records the Content Ideas trend a post was started from; it lives in the generation's `input` JSON, so no migration.

### Plans
`Workspace.plan` (`starter` / `growth` / `pro`, default `starter`, in `business.prisma`; unknown values behave as `starter`). Feature access is computed in `src/lib/plans.ts` from the plan and the segment (clinic for `healthcare-*` industries, else business). Migration `20261006090000_add_plans_stock_appointments` moved existing workspaces to `growth`. Plans gate features commercially; the product module flags in `src/lib/features.ts` are separate.

### Asset
A business-owned or generated media file. `type` (logo · photo · product · team · video · marketing · generated), `source` (upload · generated · stock), `storagePath` (key in the storage backend, not a URL), `mimeType`, `width?`, `height?`, `bytes`, `durationSec?` and `posterPath?` (video assets: length, and the storage key of a JPEG still frame), `description`, `tags[]`, `attribution?` (required credit for stock), `usageCount`, `lastUsedAt?`. Embeddings are deferred.

### ContentGeneration
One run of the content generation pipeline. `format` (`image_post`: one 1080×1350 image; `video`: a 15–30 s 1080×1920 MP4), `input` (JSON: `topic`, `platform`, `tone?`, `notes?`, `assetIds?`, `excludeAssetIds?`), `status` (queued · running · completed · failed), `currentStage`, `stages` (JSON map keyed by stage: `status`, `output`, `provider`, `model`, `costUsd`, `latencyMs`, `attempts`, `error?`, timestamps), `outputAssetId` (the final rendered Asset), `costUsd` (total), `version` and `parentId` (regenerations create a new version linked to its parent), `createdById`, `completedAt`.

Stages run in order: `script → storyboard → asset_selection → image_generation → composition → quality_check` (`GENERATION_STAGES`). Each stage's `output` is validated by its Zod schema in `src/lib/pipeline/schemas.ts` (`postScriptSchema`, `storyboardSchema`, `assetSelectionSchema`, `imageGenerationSchema`, `compositionSchema`, `qualityReportSchema`). `image_generation` is `skipped` when a business photo is used. A stage's `costUsd` accumulates across attempts (QC can send work back); `attempts` counts them. Generated backgrounds and the final post are stored under `{workspaceId}/generations/{generationId}/`; the post is also an `Asset` of type `generated`. For videos the script adds `beats` (one line per scene, `videoScriptSchema`) and `voiceover` (one spoken sentence per scene and for the closing card), the storyboard has several `reel` scenes with `motion` and `durationSec` plus an `endCard`, and the composition output adds `video` (duration, fps, renderer, per-scene start, length and report, the voiceover's lines and timing, the background `music` used (provider, tone, whether cached, licence), and WebVTT `captions`); the MP4 is a `generated` Asset with `mimeType` `video/mp4`.

### Publication, SocialConnection (publishing; flag `publishing`)
`Publication`: one attempt to publish a finished post or video to a platform. `generationId`, `assetId` (the `generated` output), `platform`, `provider` (`ayrshare`, `mock`), `status` (queued · running · scheduled · published · failed), `caption` and `hashtags` (copied from the script when started), `scheduledFor?`, `externalId?` (the provider's post id, what insights are read by), `permalink?`, `attempts`, `error?`, `predictedScore?`, `publishedAt?`. A failed publication stays as history; publishing again is a new row. `SocialConnection`: a workspace's link to a provider, `provider`, `label`, `status` and `secretEnc` (the provider profile key, AES-256-GCM with `SOCIAL_TOKEN_KEY`). RLS is on with **no policy**, so only the server can read it; the browser sees the connection without the secret.

### WorkspaceAiSecret (migration `20261014100000_add_workspace_ai_secrets`)
A workspace's own AI provider key. `workspaceId`, `provider` (`anthropic` · `openai` · `gemini`; unique per workspace), `secretEnc` (the key or comma-separated rotation pool, AES-256-GCM with `AI_SECRETS_KEY`, bound to `ai:{workspaceId}:{provider}` as authenticated data), `last4` (the only part the browser is told), `updatedById?`. Cascades with the workspace. RLS is on with **no policy**, so only the server reads it. Repository: `listAiSecrets` (metadata, safe for the browser), `getAiSecretRecords` (with `secretEnc`, server only), `saveAiSecret`, `deleteAiSecret`. The migration is not applied by the app: run `npm run db:deploy`.

### RetentionContact, RetentionOutreach (retention; flag `retention`)
`RetentionContact`: a patient or customer a business keeps in touch with. `name`, `phone` (digits with country code, unique per workspace), `language` (`en` | `hi`), `treatment`, `lastVisitOn` / `followUpOn` (calendar dates as `YYYY-MM-DD` strings in the workspace timezone), `recallAfterDays?`, `appointmentAt?` (an instant), `consent` (`confirmed` | `unknown`), `optedOutAt?` (set means never message), `notes`. `RetentionOutreach`: one message to a contact, `kind` (appointment · followup · recall), `channel` (`whatsapp-link`: the owner opened a wa.me link; `whatsapp-api`: sent or attempted through a provider), `status` (`opened` for links; for API sends `pending` · `queued` · `sent` · `delivered` · `read` · `failed`, or `blocked` when Sitare refused it), `provider` (`twilio` · `mock`), `providerMessageId` (unique; delivery callbacks are matched on it), `error` (why it failed or was blocked), `language`, `message`, `updatedAt`. It drives the cooldown between messages (any channel; `failed` and `blocked` rows do not count) and is the log of API sends. Migration `20261014090000_add_retention_whatsapp_api` adds the API columns (existing rows become `opened`) and a phone index for STOP handling. Both cascade-delete with the workspace; deleting a contact deletes its outreach. See docs/plans/RETENTION.md.

### CoworkerBrief
The Business Co-worker's brief per workspace (newest first; `intelligence.prisma`): `status` (`generating`/`ready`/`failed`), `content` (validated by `coworkerBriefContentSchema`: summary, trends, products, moves, weeklyPlan, contentIdeas, customerTipIdeas), `sources` (web results), `provider`, `error`.

### Customer, CustomerMessage, AssistantSettings (`operations.prisma`)
A business's customers or patients: contact details, private `notes` and `tags` (never shown in the portal), `consentAt`/`consentNote` (null = no consent, sending blocked), unique secret `accessToken` for the portal, `lastSeenAt`. Messages: `kind` (`tip`, `reminder`, `note`, `prescription`, `chat`), `sender` (`business`, `customer`, `assistant`), `title`, `body`, `data` (a `PrescriptionData` for prescriptions), `readAt`. Deleting a customer cascades to their messages. `AssistantSettings`: one row per workspace (defaults when absent): `enabled`, `name`, `greeting`, `instructions` for the customer-facing assistant. Migration `20261005180000_add_coworker_and_customers` (with RLS). Customers are separate from the retention contacts above.

### Product and SupplierQuote (`operations.prisma`)
Items the business sells (`mrp`, `sellingPrice`, `stock`, `reorderLevel`, `monthlySales`, nearest `expiryDate`) and wholesaler quotes per item (`costPrice`, `schemeBuy`/`schemeFree`, `discountPct`, `creditDays`, `minOrderQty`). Margins and verdicts are computed on read by `src/lib/stock/margins.ts`, never stored.

### Appointment (`operations.prisma`)
Per customer: `startsAt`, `durationMin`, `service`, `status` (`booked`, `confirmed`, `completed`, `no-show`, `cancelled`), `remindedAt`, `followUpOn`. Deleting a customer deletes their appointments.

### Post
A published piece of content. Posts Sitare published also carry `generationId` (what made them), `externalId` and `metricsUpdatedAt`; `(workspaceId, externalId)` is unique.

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
One row per workspace per day: `date`, `reach`, `impressions`, `engagement`, `followers`, `followerDelta`, `posts`, `profileVisits`. Unique on `(workspaceId, date)`. Written daily by the insights cron (`src/lib/publish/snapshots.ts`) as an idempotent upsert: one row per UTC day holding the total across the workspace's connected platforms (there is no platform column), with `followerDelta` worked out against the previous day's row.

### Trend
`name`, `type` (topic · hashtag · format · industry · seasonal), `description`, `trendScore`, `growthRate` (% week over week), `competition`, `industryRelevance`, `opportunityScore`, `label` (Rising · Growing · Exploding · Early Opportunity), `volume`, `history[12]`, `platforms[]`, `peakWindow?`, `contentIdeas[]`, `relatedHashtags[]`. Trends may be global (`workspaceId = null`) or workspace-specific. `origin` is `seed` for seeded/demo trends and `live` for trends the background fetcher matched to the workspace (`signalId` points at the TrendSignal, `expiresAt` hides it once stale; `listTrends` filters expired rows).

### TrendSignal and TrendObservation
Raw trending keywords collected by the trend fetcher (`src/lib/trends`), global — not tied to a workspace. `source` (google_trends · gdelt · calendar), normalised `key`, `title`, `kind` (topic · news · seasonal), `region` (`IN`, `IN-UP`), `language`, `traffic` (Google's approximate searches, 0 when unknown), `newsItems[]` ({title, url, source}), `imageUrl?`, `eventDate?` (calendar), `topic?` (the industry a news query was for), `firstSeenAt`, `lastSeenAt`, `seenCount`. Unique on (`source`, `key`, `region`). Each fetch appends a `TrendObservation` (`observedAt`, `traffic`) used for velocity. RLS is enabled with no client policies: only the server reads and writes these tables.

### WorkspaceLocation, LocalEvent and SourceHealthDaily
Also used by the trend fetcher; all in `intelligence.prisma`.

- **WorkspaceLocation**: a workspace's service area (one primary row): `countryCode`, `stateCode` (`IN-MH`), `stateName`, `district?`, `city`, `cityCanonical` (Bengaluru, not Bangalore), `locality?`, `pincode?`, `lat?`/`lng?`, `geoSource` (`pincode` · `manual` · `backfill`), `customerLanguages[]`, `serviceRadiusKm`, `confirmedAt?`. Seeded unconfirmed by onboarding (or `npm run trends:backfill-locations`), confirmed in Settings. Workspace-membership RLS. `Workspace.location` stays as the free-text original.
- **LocalEvent**: festivals and local events that extend or override the bundled calendar in `data/local-events/<year>.json`: `name`, `aliases[]`, `kind`, `states[]` (ISO codes), `cities[]` (slugs), `startDate`/`endDate` (IST dates), `leadDays`, `peakDays`, `industryAffinity`, `sensitivity` (`celebration` · `solemn`), `source`. Global, server-only (RLS on, no policy).
- **SourceHealthDaily**: per trend source, region and day: attempts, ok / empty / error / 429 counts, latency p50/p95 (with the last samples), item count and the newest item's age. Global, server-only.

Migrations `20261018100000_source_cache_health`, `20261018110000_local_events`, `20261018120000_workspace_locations`, `20261018130000_trend_observation_feedback`.

Derivations: `opportunityScore = 0.30·trendScore + 0.25·min(growth/90,1)·100 + 0.20·(100−competition) + 0.25·industryRelevance`. Label rules are in `src/lib/demo/seed.ts` (`labelFor`).

### Competitor and CompetitorPost
`name`, `handle`, `platform`, `location`, `followers`, `followerHistory[26]` (weekly), `postsPerWeek`, `avgEngagementRate`, `avgReach`, `topTopics[]`, `formatMix` (JSON, % per format), `categoryMix` (JSON), `trendAdoption` 0–100, `color`, `addedAt`, and `recentPosts[]` (title, format, category, platform, publishedAt, likes, comments, shares, reach, engagementRate).

### CalendarItem
`title`, `date` (YYYY-MM-DD), `time?` (HH:mm), `platform`, `format`, `category`, `status` (idea → draft → ready → scheduled → published), `notes?`, `predictedScore?`, `source` (manual · ai · trend).

### ChatMessage
Reserved for persisting Strategist conversations server-side (`role`, `content`, `createdAt`). The MVP keeps chat in the browser; the table exists for the upgrade.

### Payment
Plan payments by UPI QR (`billing.prisma`, `src/lib/billing`, flag `billing`): `plan`, `months`, `amountPaise` (set by the server), `reference` (12-digit UTR, unique), `payerName`, `payerVpa`, `paidOn`, `proofPath?` (screenshot in storage), `status` (pending · approved · rejected), `reviewedById`, `reviewedAt`, `reviewNote`, and on approval `periodStart`/`periodEnd`. There is no subscription table: the subscription is worked out from approved periods, and `Workspace.plan` is kept in step with it. `ON DELETE RESTRICT` to Workspace, so payment records are never removed with it. RLS on with no policy. See [BILLING.md](../guides/BILLING.md).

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
createBrief · updateBrief · getLatestBrief
listCustomers · getCustomer · getCustomerByToken · createCustomer · updateCustomer · deleteCustomer
listCustomerMessages · addCustomerMessage · markCustomerMessagesRead · getAssistantSettings · saveAssistantSettings
listProducts · getProduct · createProduct · updateProduct · deleteProduct · listSupplierQuotes · upsertSupplierQuote · deleteSupplierQuote
listAppointments · createAppointment · updateAppointment · deleteAppointment
listTrendSignals · recordTrendSignals · pruneTrendSignals · listAllWorkspaces · replaceLiveTrends
getWorkspaceLocation · saveWorkspaceLocation · listWorkspaceLocations · listLocalEvents · saveLocalEvents
```


Asset and generation methods are always scoped by `workspaceId`; an id from another workspace behaves as not found. Both tables have RLS policies matching the other workspace-scoped tables.

`getRepository()` in `src/lib/data/index.ts` returns the Prisma implementation when `DATABASE_URL` is set and a `SELECT 1` succeeds, otherwise the static implementation. The choice is cached per process.

## Prisma workflow

```bash
npm run db:generate   # regenerate the client after editing a file in prisma/schema/
npm run db:push       # sync schema to the database without migrations (dev)
npm run db:migrate    # create a migration (needs a shadow DB without Supabase's auth schema: fails against Supabase)
npm run db:deploy     # apply pending migrations to an existing database such as Supabase
npm run db:seed       # load the demo dataset (idempotent for the demo workspace)
npm run db:studio     # browse data
```

Prisma 7 with the `@prisma/adapter-pg` driver adapter; the connection string is provided by `prisma.config.ts` (CLI) and `src/lib/data/prisma-client.ts` (runtime).
