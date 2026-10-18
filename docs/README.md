# Sitare documentation

Start with the top-level [README](../README.md) for the project status. The docs are grouped by what you want to do:

| Folder | What is in it | Read it when |
|---|---|---|
| [`guides/`](guides) | How to install, configure, deploy, test, use and extend Sitare | You are running or changing the app |
| [`reference/`](reference) | How the finished system works: architecture, data model, API, features, limitations | You need a fact about what exists today |
| [`plans/`](plans/README.md) | Plans with status, decisions and open work, plus the roadmap | You are deciding what to build or checking what is planned |
| [`research/`](research) | Dated research behind tool, data-source and trend-source choices | You question a choice, or need to re-check a price or limit |
| [`history/`](history) | The chronological build log | You want to know how and when something was built |

Two pages stay at the top level because `CLAUDE.md` and the PR rules point to them: [TEAM](TEAM.md) (four lanes,
ownership, shared files, database and PR workflow) and [MVP_SCOPE](MVP_SCOPE.md) (what ships on `main`, flags, optional modules).

## Guides — `guides/`
- [Getting started](guides/GETTING_STARTED.md): install, run, configure
- [User guide](guides/USER_GUIDE.md): how to use every page
- [Configuration](guides/CONFIGURATION.md): environment variables, AI providers, key rotation
- [Deployment](guides/DEPLOYMENT.md): Vercel, Docker, Node
- [Developer guide](guides/DEVELOPER_GUIDE.md): conventions, how to extend
- [Testing](guides/TESTING.md): checks and verification status
- [AI kickoff prompt](guides/AI_KICKOFF_PROMPT.md): the shared prompt every team member pastes into their AI tool

## Reference — `reference/`
- [Architecture](reference/ARCHITECTURE.md): layers, request flow, design decisions per module
- [Data model](reference/DATA_MODEL.md): domain types, Prisma schema, demo dataset
- [API](reference/API.md): HTTP routes with examples
- [Features](reference/FEATURES.md): route-by-route reference
- [Limitations](reference/LIMITATIONS.md): what is real, simulated or unproven
- [Live trend pipeline](reference/TREND_PIPELINE.md): local trend scrapers, ranking, safety, business matching, trend → post, learning loop

## Plans — `plans/`
See the [status board and roadmap](plans/README.md).
- [Generation pipeline](plans/GENERATION_PIPELINE.md) · [Short video pipeline](plans/VIDEO_PIPELINE.md) · [Manual video editor](plans/VIDEO_EDITOR.md)
- [Onboarding and local-business focus](plans/ONBOARDING.md) · [Retention (WhatsApp follow-ups)](plans/RETENTION.md)

## Research — `research/`
[Generation tooling](research/GENERATION_TOOLING.md) · [Trend sources](research/TREND_SOURCES.md) · [Live trend scraping status](research/TREND_SCRAPING_STATUS.md) · [Platform data sources](research/DATA_SOURCES.md)

## History — `history/`
[Build log](history/BUILD_LOG.md) · [Trend pipeline audit](history/TREND_PIPELINE_AUDIT.md) (phase 0 of the live trend pipeline)

## Sales — `sales/`
- [Sitare for Clinics](sales/CLINICS.md): pitch, plans, feature status, demo script
- [Sitare for Businesses](sales/BUSINESSES.md): pitch, plans, feature status, demo script

## Where does a new fact go?

| It is about… | Put it in |
|---|---|
| A decision, a phase or what is still open for one feature | that feature's plan in `plans/` (update its header and *Status*) |
| Cross-plan priority | the roadmap in `plans/README.md` |
| How shipped code works | `reference/ARCHITECTURE.md` (and `DATA_MODEL.md` / `API.md` for schema and routes) |
| A new environment variable | `guides/CONFIGURATION.md` and `.env.example` |
| Something simulated, unproven or capped | `reference/LIMITATIONS.md` |
| An external tool, price or limit you checked | `research/`, with the date |
| What happened when | `history/BUILD_LOG.md` |

Changes to `docs/reference/ARCHITECTURE.md`, `CLAUDE.md` and `.github/` need agreement from all four lane leads
(see [TEAM](TEAM.md)).
