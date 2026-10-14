# Sitare — Project Context

## What is Sitare?

Sitare is an AI-powered content intelligence and content creation platform
for small and local businesses.

The platform helps businesses:
1. Understand what content they should create.
2. Generate that content using AI.
3. Customize it using their brand identity.
4. Publish it to social platforms.
5. Analyze performance.
6. Use performance data to improve future recommendations.

The core product loop is:

Business Context
→ Content Intelligence
→ Recommendation
→ Content Creation
→ Publishing
→ Performance
→ Learning
→ Better Recommendations


## Core Product Modules

### 1. Business Profile
Stores:
- Business information
- Industry
- Location
- Services/products
- Target audience
- Goals
- USP
- Brand colors
- Logo
- Fonts
- Tone
- Language
- Brand guidelines
- Business assets

### 2. Content Intelligence Engine

Responsible for:
- Trend analysis
- Topic discovery
- Content recommendations
- Content ideas
- Content pillars
- Scripts
- Hooks
- CTAs
- Captions
- Hashtags
- Storyboards
- Platform-specific adaptation

### 3. AI Content Generation

The system should generate:
- Images
- Short video clips
- Reels
- Voiceovers
- Subtitles
- Audio
- Captions

The generation system must be provider-agnostic.

Do NOT tightly couple the application to one AI provider.

Use an abstraction layer for:
- LLM
- Image generation
- Video generation
- Voice/TTS
- Speech-to-text


### 4. Content Generation Pipeline

The expected flow is:

Idea
→ Script
→ Storyboard
→ Scene planning
→ Asset selection
→ AI generation
→ Composition
→ Branding
→ Rendering
→ Quality check
→ Final content

The system should support scene-level regeneration.


### 5. Canva Integration

Canva is considered a design infrastructure layer.

Canva should NOT be treated as the intelligence layer.

Sitare should own:
- Business intelligence
- Recommendations
- Content strategy
- Generation orchestration
- Business context
- Performance analysis

Canva may be used for:
- Templates
- Brand styling
- Design composition
- Editable designs
- Typography
- Layout
- Graphics
- Resizing
- Export

The architecture should allow Sitare to use Canva where appropriate without making the entire system dependent on Canva.


### 6. Generation Orchestrator

The Generation Orchestrator is responsible for:

- Building prompts
- Injecting business context
- Selecting models
- Managing generation jobs
- Running parallel generation
- Managing retries
- Managing timeouts
- Tracking cost
- Validating outputs
- Saving generated assets
- Maintaining generation history

Frontend should NEVER directly call AI providers.

Correct:

Frontend
→ Sitare Backend
→ Generation Orchestrator
→ AI Abstraction Layer
→ AI Provider


### 7. Asset System

Businesses can upload:
- Logos
- Photos
- Videos
- Product images
- Team photos
- Existing marketing material

The system should prefer authentic business assets when appropriate.

Assets should have metadata such as:
- Asset type
- Description
- Tags
- Business
- Usage history
- Embeddings where useful


### 8. Quality Control

Generated content should be validated for:

- Business relevance
- Brand consistency
- Text accuracy
- Spelling
- Readability
- CTA presence
- Content safety
- Script/visual consistency
- Platform requirements

Failed outputs should be regenerated or sent back to the appropriate generation stage.


### 9. Analytics

Track:
- Views
- Reach
- Likes
- Comments
- Shares
- Saves
- Watch time
- Completion rate
- Clicks
- Leads
- Bookings/conversions where available

Performance data feeds back into the Content Intelligence Engine.


## Architectural Principles

1. Modular architecture.
2. AI-provider agnostic.
3. Business-context driven generation.
4. Asset-first content creation.
5. Asynchronous generation for expensive AI jobs.
6. Scene-level regeneration.
7. Versioned content.
8. Cost-aware model selection.
9. Quality control before final delivery.
10. Performance-driven feedback loop.

## Development Rules

Before implementing a feature:

1. Understand the existing architecture.
2. Check existing services/components before creating new ones.
3. Do not duplicate functionality.
4. Keep AI provider integrations behind abstractions.
5. Do not hard-code business-specific data.
6. Do not replace working architecture unnecessarily.
7. Keep frontend, backend, AI orchestration and storage responsibilities separated.
8. Update relevant documentation when architecture changes.
9. Prefer small, testable changes.
10. Explain architectural consequences before making major changes.
11. Four people work in parallel, one lane each (A Business & Brand, B Content Intelligence,
    C Generation, D Distribution & Learning). Check docs/TEAM.md and .github/CODEOWNERS for who owns the
    files you are about to change. Stay inside your lane's directories; reach other lanes only through
    the seams listed in docs/TEAM.md, and keep edits to shared-core files (`types.ts`, `features.ts`,
    `navigation.ts`, `data/`, migrations) minimal.

## Current Development Goal

Build an MVP that can take:

Business Profile
+
Business Assets
+
Content Topic

and produce:

A publishable, branded image or 15–30 second social-media video.

The output quality is more important than the number of features.

MVP scope: `main` ships only Business Profile, Brand Assets, Content Ideas and the AI Generator.
Other modules live on `feature/*` branches behind flags in `src/lib/features.ts`;
see docs/MVP_SCOPE.md before adding features to `main`.
