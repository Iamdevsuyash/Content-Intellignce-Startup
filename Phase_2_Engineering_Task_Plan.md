# Sitare Content Intelligence — Phase 2 Engineering Task Plan

## 0. Objective

Turn the existing static Claude Code prototype into a usable Phase 2 MVP for real design partners.

The target is not to make every existing screen fully dynamic. The target is to make one coherent product loop real:

**Business → Business Brain → Trends + History + Performance → Recommendations → Content Generation → Calendar/Draft → Performance → Learning**

The existing prototype should be preserved and evolved, not rebuilt from scratch.

---

# 1. Phase 2 Product Scope

## Core MVP

The MVP must make these workflows real:

1. Business onboarding / workspace setup
2. Persistent business profile ("Business Brain")
3. Real content recommendations
4. Real AI content generation
5. Trend ingestion and business-specific trend matching
6. Content calendar / saved drafts
7. Basic performance analytics
8. Performance-informed recommendations
9. Feedback capture from design partners
10. Usage instrumentation

## Secondary / Partial Features

These can remain limited or partially functional:

- Competitor analysis
- Content prediction / opportunity scoring
- Strategist chat
- Advanced analytics
- Advanced reporting

## Defer

Do not prioritize these for the first MVP:

- Full automatic social publishing
- Large-scale social scraping
- Complex competitor intelligence
- Sophisticated ML forecasting
- Multi-agent systems
- Enterprise permissions
- Real-time collaboration
- Large-scale infrastructure / microservices

---

# 2. Current Prototype: Starting Point

The current prototype already contains:

- Next.js App Router
- 92 TSX components
- Prisma/PostgreSQL repository layer
- Static repository fallback
- AI API routes
- Analytics
- Trends
- Ideas
- Generator
- Calendar
- Competitors
- Predictor
- Strategist
- Settings
- Deterministic mock data
- Zod validation

The prototype currently relies heavily on:

- Static/mock data
- Deterministic AI mocks
- Hardcoded demo workspace
- LocalStorage state
- Synthetic competitors
- Derived ideas
- Ephemeral generator history

Reference: existing architectural inspection.

---

# 3. Guiding Engineering Principles

## 3.1 Preserve the existing UI

Do not rebuild the product UI unless a workflow is fundamentally wrong.

Use the current screens as the presentation layer and progressively replace mock data with real services.

## 3.2 Build vertical slices

Do not make every page independently functional.

Instead:

**Database → Service → API → UI → User action → Database**

must work end-to-end for the most important workflows.

## 3.3 AI must be behind an abstraction

Do not scatter direct LLM calls throughout the application.

Use an AI service layer so providers/models can change without rewriting the product.

## 3.4 LLM output must be structured

LLMs should return validated JSON through Zod schemas.

Never directly trust arbitrary model output.

## 3.5 Business logic must not live in React components

Components should render and collect input.

Domain logic belongs in services.

## 3.6 Do not over-engineer

Prefer:

- Next.js
- PostgreSQL/Supabase
- Prisma
- pgvector
- server-side services
- background jobs
- LLM APIs

Avoid premature microservices, Kubernetes, Kafka, custom ML infrastructure, etc.

---

# 4. Target Architecture

```text
                         ┌─────────────────────┐
                         │      Next.js UI     │
                         └──────────┬──────────┘
                                    │
                            API / Server Actions
                                    │
                         ┌──────────▼──────────┐
                         │ Application Services │
                         ├──────────────────────┤
                         │ Business Service     │
                         │ Content Service      │
                         │ Trend Service        │
                         │ Recommendation Svc   │
                         │ Analytics Service    │
                         │ Feedback Service     │
                         └──────────┬───────────┘
                                    │
              ┌─────────────────────┼──────────────────────┐
              │                     │                      │
              ▼                     ▼                      ▼
       PostgreSQL              AI Service             Job System
       + pgvector              abstraction             / workers
              │                     │                      │
              │              ┌──────┴──────┐        ┌──────┴──────┐
              │              │             │        │             │
              ▼              ▼             ▼        ▼             ▼
        Persistent       LLM Provider   Embeddings  Trends      Analytics
          State
```

---

# 5. Target Domain Model

## Existing core entities

Keep and improve:

- Workspace
- Post
- DailyMetric
- Trend
- Competitor
- CalendarItem
- ChatMessage

## Add

### ContentOpportunity / Recommendation

```text
id
workspaceId
title
description
contentType
contentPillar
reason
opportunityScore
trendId?
sourcePostId?
status
createdAt
expiresAt
```

Statuses:

```text
NEW
SAVED
GENERATED
DISMISSED
```

### GeneratedContent

```text
id
workspaceId
recommendationId?
type
hook
script
caption
cta
visualDirection
model
promptVersion
status
createdAt
updatedAt
```

### Feedback

```text
id
workspaceId
userId?
type
targetType
targetId
rating?
comment
createdAt
```

Feedback types:

```text
CONTENT_FEEDBACK
RECOMMENDATION_FEEDBACK
TREND_FEEDBACK
PRODUCT_FEEDBACK
```

### User

Connect application users to Supabase Auth.

### WorkspaceMembership

```text
userId
workspaceId
role
```

Roles:

```text
OWNER
MEMBER
VIEWER
```

---

# 6. Engineering Tasks

## TASK 0 — Repository Audit and Baseline

### Goal

Understand the current code before modifying it.

### Work

- [ ] Run the current application locally
- [ ] Run all existing tests
- [ ] Record current test failures
- [ ] Inspect package versions
- [ ] Inspect Prisma schema
- [ ] Inspect repository interface
- [ ] Inspect API routes
- [ ] Identify all mock-data dependencies
- [ ] Identify all LocalStorage dependencies
- [ ] Identify all hardcoded demo-workspace dependencies
- [ ] Create a dependency map for major product workflows

### Acceptance Criteria

- Application runs locally
- Existing tests have a documented baseline
- No major architecture changes are made yet
- Team understands where each mock source is used

---

# 7. TASK 1 — Clean the Technical Foundation

### Goal

Make the codebase safe to build on.

### Work

- [ ] Align `prisma` and `@prisma/client` versions
- [ ] Verify Prisma generation
- [ ] Verify database adapter configuration
- [ ] Standardize environment variables
- [ ] Create `.env.example`
- [ ] Separate development/test/production configuration
- [ ] Verify TypeScript build
- [ ] Verify linting
- [ ] Verify existing unit tests
- [ ] Establish CI checks if not already present

### Acceptance Criteria

```text
npm install
npm run build
npm test
```

work reliably in a clean environment.

---

# 8. TASK 2 — Supabase/PostgreSQL Foundation

### Goal

Move persistent application data from the static repository to real PostgreSQL.

### Work

- [ ] Create Supabase project
- [ ] Configure pooled database URL
- [ ] Configure direct migration URL
- [ ] Configure Prisma
- [ ] Create baseline migration
- [ ] Deploy schema
- [ ] Make seed script idempotent
- [ ] Seed demo workspace
- [ ] Verify CRUD operations
- [ ] Verify database connection in deployment

### Acceptance Criteria

A fresh deployment can:

1. Connect to PostgreSQL
2. Run migrations
3. Seed demo data
4. Read/write workspace data
5. Persist changes after refresh

---

# 9. TASK 3 — Authentication and Multi-Tenancy

### Goal

Remove the hardcoded demo workspace from production application logic.

### Work

- [x] Add Supabase Auth
- [x] Add user model/mapping
- [x] Add WorkspaceMembership
- [x] Resolve current user server-side
- [x] Resolve active workspace
- [x] Replace `DEMO_WORKSPACE_ID`
- [x] Add workspace roles
- [x] Add PostgreSQL RLS policies
- [x] Test cross-workspace isolation

### Acceptance Criteria

User A cannot access User B's workspace data.

---

# 10. TASK 4 — Real Business Profile / Business Brain

### Goal

Turn the current settings/profile surface into persistent product data.

### Business Brain

Capture:

```text
Business name
Industry
Location
Services
Products
Target audience
USPs
Offers
Brand tone
Content preferences
Prohibited topics
Content goals
Competitors
```

### Work

- [ ] Make workspace settings editable
- [ ] Persist settings
- [ ] Validate with Zod
- [ ] Create business-context service
- [ ] Create normalized Business Brain object
- [ ] Add versioning if useful
- [ ] Ensure AI services can consume the Business Brain

### Acceptance Criteria

A design partner can enter their business once and the AI can consistently use that information.

---

# 11. TASK 5 — AI Provider Abstraction

### Goal

Create one controlled interface for all LLM functionality.

### Structure

```text
src/services/ai/
├── provider.ts
├── models.ts
├── prompts/
│   ├── business-analysis.ts
│   ├── content-ideas.ts
│   ├── content-generation.ts
│   ├── trend-analysis.ts
│   └── performance-analysis.ts
└── schemas/
    ├── ideas.ts
    ├── content.ts
    ├── trends.ts
    └── insights.ts
```

### Work

- [ ] Define AI provider interface
- [ ] Implement chosen provider
- [ ] Add model configuration
- [ ] Add timeout handling
- [ ] Add retry policy
- [ ] Add structured output validation
- [ ] Add token/cost logging
- [ ] Add prompt versioning
- [ ] Remove direct provider logic from UI components

### Acceptance Criteria

The application can change LLM provider/model without changing domain logic.

---

# 12. TASK 6 — Business Context / Retrieval Layer

### Goal

Give AI the right context instead of dumping all data into prompts.

### Context sources

```text
Business Brain
+
Recent content
+
Historical performance
+
Relevant trends
+
Content goals
+
Recent recommendations
```

### Work

- [ ] Create context builder
- [ ] Add relevance filtering
- [ ] Add recent-content selection
- [ ] Add performance summarization
- [ ] Add trend retrieval
- [ ] Add context-size limits
- [ ] Log context sources for debugging

### Acceptance Criteria

Every recommendation/generation can identify which business context influenced it.

---

# 13. TASK 7 — ContentOpportunity / Recommendation Engine

### Goal

Make recommendations the central product object.

### Input

```text
Business Brain
+
Historical content
+
Performance
+
Trends
+
Goals
```

### Output

```text
Recommendation
├── title
├── content type
├── content pillar
├── reason
├── score
├── source trend
└── source evidence
```

### Work

- [ ] Create Recommendation model
- [ ] Create repository methods
- [ ] Create RecommendationService
- [ ] Create scoring logic
- [ ] Use LLM for reasoning, not basic database calculations
- [ ] Store recommendations
- [ ] Add save/dismiss actions
- [ ] Add recommendation status transitions

### Acceptance Criteria

The Ideas page displays real, persistent recommendations generated from the business context.

---

# 14. TASK 8 — Real Content Generation

### Goal

Turn recommendations into usable content.

### Supported initial outputs

- Reel script
- Caption
- Hook
- CTA
- Visual direction
- Carousel outline

### Work

- [ ] Connect generator to real AI service
- [ ] Pass selected recommendation
- [ ] Pass Business Brain
- [ ] Pass relevant trend context
- [ ] Validate structured output
- [ ] Persist GeneratedContent
- [ ] Support regeneration
- [ ] Support editing
- [ ] Track model/prompt version

### Acceptance Criteria

A user can:

```text
Recommendation
→ Generate
→ Edit
→ Save
→ Refresh page
→ Still see content
```

---

# 15. TASK 9 — Trend Intelligence Pipeline

### Goal

Replace synthetic trends with a small real trend pipeline.

### Architecture

```text
Trend Sources
↓
Ingestion
↓
Normalization
↓
Deduplication
↓
Classification
↓
Embedding
↓
Trend Store
↓
Business Relevance
↓
Recommendation
```

### Work

- [ ] Select 1–2 initial reliable trend sources
- [ ] Build ingestion jobs
- [ ] Normalize trend records
- [ ] Deduplicate trends
- [ ] Store source + timestamp
- [ ] Categorize trend type
- [ ] Generate embeddings
- [ ] Store embeddings with pgvector
- [ ] Retrieve relevant trends for each business
- [ ] Generate business-specific opportunities

### Important

Do not attempt to scrape the entire internet for MVP.

### Acceptance Criteria

A business can receive trend opportunities that are specifically relevant to its industry and context.

---

# 16. TASK 10 — Analytics and Performance Intelligence

### Goal

Turn analytics into a feedback mechanism.

### Work

- [ ] Keep existing analytics UI
- [ ] Persist post metrics
- [ ] Normalize performance metrics
- [ ] Extract content attributes
- [ ] Associate performance with content type/pillar
- [ ] Calculate basic historical patterns
- [ ] Generate performance insights
- [ ] Feed insights into RecommendationService

### Initial insight examples

```text
Educational Reels receive more saves than promotional posts.

Short videos have higher average completion/engagement.

Local-topic content performs better than generic content.
```

Avoid unsupported claims when data volume is low.

### Acceptance Criteria

Performance data can influence the next set of recommendations.

---

# 17. TASK 11 — Calendar and Draft Persistence

### Goal

Remove unnecessary LocalStorage dependency.

### Work

- [ ] Persist calendar changes in PostgreSQL
- [ ] Remove calendar LocalStorage fallback for authenticated users
- [ ] Persist draft content
- [ ] Link calendar item to GeneratedContent where appropriate
- [ ] Add status transitions
- [ ] Support draft/scheduled/published states

### Acceptance Criteria

Calendar state survives:

- page refresh
- logout/login
- browser restart
- different device

---

# 18. TASK 12 — Feedback System

### Goal

Capture product feedback from design partners inside the product.

### Work

- [ ] Add Feedback model
- [ ] Add quick feedback controls
- [ ] Add feedback on recommendations
- [ ] Add feedback on generated content
- [ ] Add feedback on trends
- [ ] Store comments
- [ ] Add admin/design-partner feedback view

### Acceptance Criteria

The team can answer:

- Which recommendations were rejected?
- Why?
- Which content was regenerated?
- Which features are repeatedly requested?

---

# 19. TASK 13 — Product Usage Instrumentation

### Track

```text
Business created
Recommendation viewed
Recommendation saved
Recommendation dismissed
Content generated
Content regenerated
Content saved
Calendar item created
Content feedback submitted
Trend viewed
Trend converted into content
```

### Work

- [ ] Define event taxonomy
- [ ] Store events
- [ ] Add basic internal usage dashboard
- [ ] Track design-partner activity

### Acceptance Criteria

You can objectively determine whether a design partner is actively using the product.

---

# 20. TASK 14 — Competitors and Prediction

These should be treated as secondary.

## Competitors

For MVP:

- [ ] Keep current UI
- [ ] Keep manually entered competitor data if useful
- [ ] Remove misleading synthetic claims
- [ ] Clearly distinguish demo/manual data from live data

Do not build a large scraping system yet.

## Prediction

Rename/reframe toward:

**Content Opportunity Analysis**

Use:

```text
Historical performance
+
format
+
topic
+
trend relevance
+
recency
```

Avoid claims such as:

> "This post will get 10,000 views."

Instead provide explainable opportunity factors.

---

# 21. TASK 15 — Strategist Chat

Keep this secondary.

### Work

- [ ] Persist ChatMessage
- [ ] Feed Business Brain into chat context
- [ ] Feed relevant recommendations/trends
- [ ] Add conversation history
- [ ] Add basic tool/context retrieval

Do not turn this into a general-purpose chatbot.

The strategist should answer questions about the business's actual content strategy.

---

# 22. TASK 16 — Replace Mock Data Strategically

Do NOT delete all mock data immediately.

Use a migration matrix:

| Surface | Current | Target |
|---|---|---|
| Business profile | Mock | Real DB |
| Dashboard | Mock/derived | Real DB |
| Analytics | Mostly real/read | Real DB |
| Calendar | Hybrid | Real DB |
| Generator | Mock/ephemeral | Real LLM + DB |
| Ideas | Derived | Recommendation DB |
| Trends | Synthetic | Real ingestion |
| Predict | Heuristic | Explainable opportunity analysis |
| Competitors | Synthetic | Manual/limited |
| Strategist | Local | DB + real context |
| Settings | Read-only | Real DB |

---

# 23. TASK 17 — Design Partner Instrumentation and Onboarding

Before onboarding partners:

- [ ] Create demo workspace template
- [ ] Create onboarding checklist
- [ ] Create business profile questionnaire
- [ ] Create feedback form
- [ ] Create partner support channel
- [ ] Create usage tracking
- [ ] Create issue/feedback log

For every design partner record:

```text
Partner
Start date
Industry
Business profile
Primary goal
Features used
Feedback
Requests
Changes shipped
Usage frequency
```

---

# 24. TASK 18 — Testing

## Unit tests

Test:

- scoring
- recommendation ranking
- trend normalization
- metric calculations
- validation schemas

## Integration tests

Test:

- database
- AI service
- recommendation service
- authentication
- workspace isolation

## E2E tests

At minimum:

```text
Sign in
↓
Create business
↓
Generate recommendations
↓
Select recommendation
↓
Generate content
↓
Save content
↓
Add to calendar
↓
Refresh
↓
Data still exists
```

---

# 25. TASK 19 — Reliability and Observability

Track:

```text
LLM latency
LLM errors
LLM cost
Token usage
Prompt version
Generation failures
Database errors
API latency
Background job failures
```

Add:

- [ ] Structured server logging
- [ ] Error boundaries
- [ ] User-friendly AI failure states
- [ ] Retry handling
- [ ] Rate limiting where needed
- [ ] Basic monitoring

---

# 26. TASK 20 — Production Deployment

### Work

- [ ] Production database
- [ ] Production authentication
- [ ] Environment variables
- [ ] Deployment pipeline
- [ ] Domain
- [ ] Error monitoring
- [ ] Database backup strategy
- [ ] Seed/demo environment
- [ ] Faculty access account
- [ ] Design partner accounts

### Acceptance Criteria

Faculty can access the deployed MVP without engineering intervention.

---

# 27. MVP Definition of Done

The Phase 2 MVP is considered functional when a real business can:

```text
1. Sign in
2. Create/complete its business profile
3. Receive personalized content recommendations
4. See relevant trend opportunities
5. Generate usable content
6. Edit/save the content
7. Put content into the calendar
8. Record/import performance
9. Receive performance-based insights
10. Receive better recommendations later
```

The product should persist all important actions.

---

# 28. Design Partner Success Criteria

For each of at least 3 partners:

- [ ] Account created
- [ ] Business Brain completed
- [ ] Recommendations viewed
- [ ] Content generated
- [ ] At least one piece saved/used
- [ ] Feedback collected
- [ ] At least one requested improvement documented
- [ ] Improvement shipped where appropriate
- [ ] Written confirmation of active usage obtained

---

# 29. Pricing Experiment

Before the end of Phase 2:

- [ ] Select most engaged design partner
- [ ] Define initial paid package
- [ ] Choose proposed monthly price
- [ ] Conduct actual pricing conversation
- [ ] Record response
- [ ] Record objections
- [ ] Record willingness-to-pay signal
- [ ] Record requested changes
- [ ] Record what was learned

The purpose is learning, not closing the sale.

---

# 30. Phase 2 Evidence Package

Prepare:

```text
/docs/phase-2/

01-mvp-overview.md
02-architecture.md
03-feature-list.md
04-design-partners.md
05-feedback-log.md
06-shipped-improvements.md
07-pricing-attempt.md
08-usage-evidence.md
09-phase-2-postmortem.md
```

Also maintain:

```text
MVP URL
Faculty login
Partner confirmations
Screenshots
Product demo video
Feedback evidence
Pricing conversation notes
```

---

# 31. Recommended Build Order

Do not change this order without a technical reason.

```text
FOUNDATION
    ↓
Database + Auth + Tenancy
    ↓
Business Brain
    ↓
AI Provider Layer
    ↓
Recommendation Model
    ↓
Recommendation Engine
    ↓
Content Generation
    ↓
Trend Pipeline
    ↓
Analytics Feedback Loop
    ↓
Calendar/Drafts
    ↓
Feedback System
    ↓
Instrumentation
    ↓
Design Partners
    ↓
Pricing Experiment
```

---

# 32. What NOT to Do

Do not:

- [ ] Rebuild the frontend from scratch
- [ ] Make every existing page dynamic before testing the core workflow
- [ ] Add features just because they look impressive
- [ ] Build a general-purpose AI chatbot
- [ ] Build large-scale social scraping
- [ ] Build custom ML models for prediction
- [ ] Hard-code LLM provider calls into components
- [ ] Let LLMs write directly to the database
- [ ] Keep important application state only in LocalStorage
- [ ] Keep using the demo workspace ID in production
- [ ] Claim precise future performance predictions
- [ ] Optimize infrastructure before design-partner usage exists

---

# 33. Primary Product Loop

Everything should ultimately reinforce this loop:

```text
             ┌──────────────────┐
             │  BUSINESS BRAIN   │
             └────────┬─────────┘
                      ↓
             ┌──────────────────┐
             │    TRENDS +      │
             │    HISTORY +     │
             │   PERFORMANCE    │
             └────────┬─────────┘
                      ↓
             ┌──────────────────┐
             │ RECOMMENDATIONS  │
             └────────┬─────────┘
                      ↓
             ┌──────────────────┐
             │ CONTENT CREATION │
             └────────┬─────────┘
                      ↓
             ┌──────────────────┐
             │   CALENDAR /     │
             │     PUBLISH      │
             └────────┬─────────┘
                      ↓
             ┌──────────────────┐
             │    PERFORMANCE   │
             └────────┬─────────┘
                      │
                      └──────────────► BETTER RECOMMENDATIONS
```

This loop is the core of the Phase 2 product.

---

# 34. Immediate Next 5 Tasks

If implementation starts today, do only these first:

1. **Audit and baseline the existing repository.**
2. **Fix Prisma/dependency/database foundation.**
3. **Implement Supabase Auth + workspace tenancy.**
4. **Make Business Profile/Business Brain persistent.**
5. **Implement the real Recommendation → AI Generation vertical slice.**

Do not begin the trend aggregator until this vertical slice works.

The first major milestone should be:

> **A real business signs in, describes itself, receives personalized recommendations, selects one, generates content, and the result persists after refresh.**

Once that works, the rest of the architecture has a real foundation.
