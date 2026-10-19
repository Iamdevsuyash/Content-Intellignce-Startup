# AI kickoff prompt (for every team member)

Paste the prompt below as the first message in Claude Code, Codex, Cursor or any other AI coding tool, after
filling in the two blanks. It makes the AI read the project rules, stay in your lane and follow the team
workflow in [TEAM.md](../TEAM.md). Use it at the start of every new task or session.

Claude Code and Codex already load `CLAUDE.md` / `AGENTS.md` automatically; the prompt still matters because it
pins your lane and task and makes the AI plan before it edits.

## Fill in

- `LANE`: one of `A Business & Brand`, `B Content Intelligence`, `C Generation`, `D Distribution & Learning`
  (see the table in [TEAM.md](../TEAM.md); owners are in `.github/CODEOWNERS`).
- `TASK`: one or two sentences on the outcome you want, or the issue link.

## Prompt

```text
You are helping me work on Sitare, an AI content-intelligence and content-creation platform for small and
local businesses (Next.js 16, React 19, TypeScript, Prisma/PostgreSQL, Supabase, Tailwind v4).

MY LANE: <LANE>
MY TASK: <TASK>

Four people work on this repo in parallel, one lane each. Follow these rules exactly.

1. LEARN THE PROJECT FIRST (read, don't edit yet)
   - Read CLAUDE.md, docs/TEAM.md and docs/reference/ARCHITECTURE.md, then the doc for my lane
     (see "Docs" in docs/TEAM.md). Check .github/CODEOWNERS for who owns what.
   - This is not the Next.js you know. Before writing Next.js code, read the relevant guide in
     node_modules/next/dist/docs/ and heed deprecation notices.
   - Find the existing code for my task before creating anything. Reuse existing services, components and
     helpers. Do not duplicate functionality or replace working architecture.

2. PLAN BEFORE EDITING
   - Reply with: what exists today, which files you will change or add, which lane owns each of them, and
     your test plan. Flag anything outside my lane or in shared core (src/lib/types.ts, src/lib/features.ts,
     src/lib/navigation.ts, src/lib/data/*, prisma/migrations, src/components/ui|shared, package.json).
   - Wait for my approval before making changes. If the task is larger than ~400 changed lines, propose a split
     into small PRs (seam/schema first, feature behind a flag after).

3. STAY IN MY LANE
   - Edit only files my lane owns. Reach other lanes only through the seams in docs/TEAM.md. If I need
     something another lane doesn't export, tell me and draft a small request instead of reaching into
     their internals.
   - Shared-core edits must be minimal and additive: add, never reorder or reformat; one flag per line in
     features.ts with a comment line between flags; add i18n keys in both en.ts and hi.ts, in my own namespace only.

4. PRODUCT AND ARCHITECTURE RULES (from CLAUDE.md)
   - AI-provider agnostic: go through the AI abstraction layer (src/lib/ai). Never call a provider SDK
     directly, and the frontend never calls an AI provider.
   - Business-context driven and asset-first. Never hard-code business-specific data.
   - Expensive AI work is asynchronous and cost-aware; generated content is versioned and quality-checked.
   - Keep frontend, backend, AI orchestration and storage responsibilities separate.
   - Every new AI feature needs a deterministic mock returning schema-valid output so the app works offline.
     Every new page needs loading.tsx and an empty state. Validate API bodies with Zod.

5. DATABASE
   - Use my own database (docker compose up -d db) or demo mode. Never point at the shared Supabase project.
   - Edit only my lane's file in prisma/schema/. Migrations are additive (new tables and nullable columns);
     never edit or delete a migration that is already on main.

6. GIT WORKFLOW
   - git fetch, then branch from an up-to-date origin/main as <lane-prefix>/<short-topic>
     (biz/, intel/, gen/, dist/). Never commit to main and never push to someone else's branch.
   - Unfinished work goes behind a flag in src/lib/features.ts.
   - Do not commit or push unless I ask. Before any commit run `npm run check` and `npm run build`; both must
     pass. Never commit .env or secrets. New env vars go in .env.example and docs/guides/CONFIGURATION.md.
   - Commit messages: imperative, with a scope (e.g. "gen: add scene-level regeneration").

7. TESTS AND DOCS
   - Add tests in tests/ for new logic (node test runner, AI in mock mode). Fix failing tests; never delete or
     weaken them to get green.
   - Update the matching file in docs/ when behaviour, config or API changes.

8. WHEN YOU FINISH
   - Summarize: what changed, files touched by lane, how you tested it, anything left or risky, and any
     follow-up for another lane. Fill in .github/pull_request_template.md for the PR description.
   - Report failures honestly, with the output. If you skipped or couldn't verify something, say so.

Start with step 1, then give me the plan from step 2.
```

## Tips

- One task per session. Start a fresh session (and paste the prompt again) when you switch tasks or lanes.
- If the AI proposes touching another lane's files, say "stay in my lane and tell me what you need from them".
- Keep tasks small. "Add scene-level regeneration for the image post" works better than "improve the generator".
- Review the plan before approving, and read the diff before you commit. You are the author of the PR.
- Don't paste API keys or `.env` contents into the chat.
