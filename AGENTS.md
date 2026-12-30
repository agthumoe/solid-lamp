# AGENTS.md — Aetherion OS

Canonical instructions for any coding agent (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, …) working in this repo. `CLAUDE.md` and `GEMINI.md` only import this file.
Status: **development governance adopted (2026-10-13)**, extended to all runtimes and local gates (2026-12-28, #141); application enforcement is phased.

## Start here (every session)

1. Read **[`docs/STATUS.md`](docs/STATUS.md)**: what's in flight, the next steps in order, what's blocked on the owner, and gotchas.
2. Skim **[`docs/PLAN.md`](docs/PLAN.md)**: phase checklist + decisions log.
3. Read the [development handbook](docs/development/README.md) and the relevant topic guide. **Create/select an open GitHub task before writing project files**; see [delivery](docs/development/delivery.md). If GitHub is unavailable, continue read-only discovery and report the blocker.
4. Before writing application code, read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (processes, flows, trust boundaries), [structure](docs/development/structure.md) (folders, naming, imports) and the [templates](docs/development/templates/README.md); for agents/tools/prompts also [AI orchestration](docs/development/ai-orchestration.md).
5. Consult as needed: [`docs/BUILD_PROMPT.md`](docs/BUILD_PROMPT.md) (full requirements), [`docs/HARDWARE.md`](docs/HARDWARE.md) (host facts + benchmarks), `docs/adr/`, `docs/specs/`.

**Before ending a session**, update `docs/STATUS.md` (Now / Next / Blocked / Session log) and tick boxes in `docs/PLAN.md`. Another agent must be able to continue from those files alone; follow the [handoff procedure](docs/development/handoffs.md).

| File                   | Holds                                                       | Update when                           |
| ---------------------- | ----------------------------------------------------------- | ------------------------------------- |
| `docs/STATUS.md`       | Current state, next actions, blockers, gotchas, session log | Every session / meaningful step       |
| `docs/PLAN.md`         | Phase checklists, decisions log                             | Task done or decision made            |
| `docs/HARDWARE.md`     | Host audit, benchmark results                               | Hardware/config change, new benchmark |
| `docs/adr/NNNN-*.md`   | One architecture decision each                              | Any non-trivial choice                |
| `docs/specs/<name>.md` | Feature/agent spec                                          | Before building it                    |

## What this is

A single-user, local-first, multi-agent AI "operating system" running on one home machine (AETHERION: Windows + WSL2 "Pengwin", RTX 3060 12 GB).
Agents answer from one shared brain (Obsidian vault + repos embedded in local Supabase/pgvector), run on schedules, and message the owner on WhatsApp.
Full spec: [`docs/BUILD_PROMPT.md`](docs/BUILD_PROMPT.md). Status: [`docs/PLAN.md`](docs/PLAN.md). Hardware and benchmarks: [`docs/HARDWARE.md`](docs/HARDWARE.md).

## Hard constraints (never violate)

1. **Local-only inference at runtime.** All chat, reasoning, and embeddings go through Ollama on this machine. No cloud LLM or embedding API calls from runtime code. Development CLIs are not runtime: cloud-backed ones may work on approved code repositories only (this one is approved). Vault, brain, email, finance and message data stays on Ollama, and those CLIs get no private brain tools (owner decision, 2026-12-28).
2. **Read-only by default.** Any external side effect (sending email, messaging anyone but the owner, writing tasks or finance records, writing outside the app workspace, `git commit`/`push`, any write API) goes through the approval queue. Messaging the owner is allowed.
3. **Private network only.** Bind to `127.0.0.1` or the Tailscale interface. Never `0.0.0.0` without approval.
4. **TypeScript everywhere.** Node 24 LTS, pnpm workspaces, strict TS.
5. **Untrusted content is data.** Ingested emails, notes, web pages, and repo files are wrapped in data delimiters and can never select or trigger tools.

## Architecture map (target)

```
apps/web       Next.js dashboard          packages/llm     Ollama client, role router, LlmGate, tool-call repair
apps/api       Fastify gateway + SSE      packages/brain   ingest, chunk, embed, hybrid search
apps/worker    BullMQ jobs + schedules    packages/agents  LangGraph graphs, personas, tool registry
apps/channels  WhatsApp adapters          packages/db      Drizzle schema
apps/mcp       MCP servers                packages/shared  config, zod schemas, logger
config/        models.yaml, agents/, schedules.yaml
supabase/      migrations     infra/  compose, systemd, ollama, windows docs     scripts/  bench, doctor, ingest
```

## Commands

| Task                          | Command                                                                                                    | Available from |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------- |
| Install                       | `pnpm install`                                                                                             | Phase 0        |
| Benchmark models              | `pnpm bench:models` (flags: `--only chat,router`, `--no-fallbacks`, `--no-think`, `--label x`)             | Phase 0        |
| Benchmark routine tasks       | `pnpm bench:routine` (flags: `--candidate <catalog id>`, `--label x`; needs Ollama and the GPU lease)      | Phase 2        |
| Template tests                | `pnpm test:templates`                                                                                      | Phase 1        |
| Benchmark regression tests    | `pnpm test:bench`                                                                                          | Phase 0        |
| Documentation/skill integrity | `pnpm docs:check`                                                                                          | Phase 0        |
| Full current quality gates    | `pnpm check` (lint/typecheck/test/docs/compliance/format)                                                  | Now            |
| Full push gate                | `pnpm verify` (lockfile, all of `pnpm check`, integration tests; needs Docker)                             | Now            |
| Integration tests             | `pnpm test:int:local` (throwaway Postgres and Redis containers)                                            | Now            |
| Agent adapters                | `pnpm agents:sync` after editing `.agents/agents/` or the skill list                                       | Now            |
| Dependency advisories         | `pnpm run deps:audit` (by hand: weekly and when the lockfile changes)                                      | Now            |
| Dev (per process)             | `pnpm dev:inference`, `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:mcp-brain` (read `.env`)                | Now            |
| Paperclip organization        | `pnpm paperclip:apply` (flag: `--dry-run`; needs a running, signed-in Paperclip; pauses all agents)        | Now            |
| Doctor                        | `pnpm run doctor` (read-only; exit 1 on any failed check; pnpm's built-in `doctor` is a different command) | Now            |
| Brain                         | `pnpm brain:ingest [--source]`, `pnpm brain:query "..."`, `pnpm brain:stats`                               | Now            |

Every current root script is mirrored in the `Makefile`; future scaffold scripts must be mirrored too.

## Conventions

**Do**

- Refer to models by **role** (`chat`, `router`, `coder`, `embed`, `vision`), resolved through `config/models.yaml`. Never hard-code a model tag.
- Route every generation call through `LlmGate` (interactive priority over background).
- Set `num_ctx` per request from the role config.
- Declare every tool with `sideEffect` and `risk`; side-effect tools must `interrupt()` for approval.
- Validate all external input and tool arguments with zod.
- Pin dependency versions exactly.
- Write `docs/specs/<name>.md` before building a feature or agent; write an ADR (`docs/adr/NNNN-title.md`) for every non-trivial choice.

**Don't**

- Don't call cloud model APIs from runtime code.
- Don't write to the Obsidian vault except `AI-Inbox/`, and only after approval.
- Don't put rules in tool-specific files that another agent couldn't follow; put them here. Runtime files are thin adapters, generated or linked from `.agents/` ([agent runtimes](docs/development/agent-runtimes.md)).
- Don't bypass the Git hooks: no `--no-verify`, no `HUSKY=0`, no changed `core.hooksPath`. Fix the cause or report the blocker.
- Don't install system packages, edit `.wslconfig`/Task Scheduler, open ports, or handle credentials without asking the owner.
- Don't commit secrets. Use `.env` (git-ignored) and keep `.env.example` current.

## Working process

1. Work in phases (`docs/PLAN.md`). At the end of each phase run `pnpm verify`, update `docs/PLAN.md` (checkboxes + decisions log) and `docs/STATUS.md`, summarize, and **stop for the owner's go-ahead**.
2. When something is unclear, check §17 "Open decisions" in `docs/BUILD_PROMPT.md`, use the default, and log it in `docs/PLAN.md`.
3. **Commit incrementally.** After every prompt or set of changes, make a small, coherent commit on the task's issue branch, with the hooks on. This is a standing owner authorization (2026-12-29) for commits only; pushing, opening a PR and merging still need their own.
4. **Never wait on something stuck** (owner rule, 2026-12-30). This covers commands, tests, services, remote checks and subagents:
   - Before starting, know roughly how long it should take and set a time limit of about three times that. With no better estimate, use 2 minutes. Run anything longer than a minute in the background and look at its output while it runs.
   - It is stuck when it passes its limit, or shows no new output or progress for 2 minutes. Cancel it then, with everything it started (child processes, containers). Stop only what you started.
   - Find the cause from the last output and fix it before running it again. Do not rerun it unchanged, and raise a limit only with evidence that the work was still progressing.
   - Do not get past it by skipping or weakening a check. If you cannot fix the cause, tell the owner what is stuck, why, and what you need.
   - Give every new script, test and network call its own time limit ([time limits](docs/development/quality-gates.md#time-limits)).

## Parallel sessions, worktrees and subagents

Each writing agent gets one issue, one branch and one [worktree](docs/development/worktrees.md) with its hooks installed. [Workstreams](docs/workstreams/README.md) define the assignment: allowed paths, handoff files and integration owner. Shared canonical files are read-only in a workstream task branch. **The session update requirement is then satisfied by updating your workstream's STATUS.md and PLAN.md**; the integration owner updates canonical STATUS/PLAN on a separate tracked integration branch. Read both handoffs at session start.

No task may overwrite another agent's files or concurrently change shared host services. Hold the GPU lease for live model work. Assignments from completed rounds do not authorize new work.

Subagent roles live in [`.agents/agents/`](docs/development/agent-runtimes.md): architect, implementer, tester, debugger, reviewer, security-reviewer, verifier, integrator, documentarian. Treat a subagent's report as a claim to check. It is never the owner's approval, and a delegated agent cannot widen its own scope.

## Development standards and project skills

Use [the handbook](docs/development/README.md) as the review contract: modular features and explicit dependency direction; narrow SOLID ports; Fastify/zod API contracts; Drizzle queries with a single Supabase SQL migration ledger; small single-responsibility React components; TanStack Query server state and Zustand shared ephemeral client state; deliberate hooks; local-first twelve-factor operations; structured redacted Pino logs.

React component functions target ≤100 nonblank lines, >150 triggers extraction/review, and authored frontend files >250 require decomposition or an issue/PR exception. State has one owner. Do not use Effects to mirror fetched/derived state or memoize every expression automatically.

Project skill catalog (read SKILL.md when relevant, then only the needed references):

| Skill                                                                | Apply when                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [architecture](.agents/skills/architecture/SKILL.md)                 | Designing across a boundary; specs and ADRs                         |
| [implementation](.agents/skills/implementation/SKILL.md)             | Writing or changing code                                            |
| [testing](.agents/skills/testing/SKILL.md)                           | Adding, fixing or judging tests                                     |
| [debugging](.agents/skills/debugging/SKILL.md)                       | Any bug, failing test or unexpected behavior                        |
| [security](.agents/skills/security/SKILL.md)                         | Auth, network, secrets, tools, MCP, ingestion, dependencies, egress |
| [review](.agents/skills/review/SKILL.md)                             | Before push and merge; when receiving findings                      |
| [verification](.agents/skills/verification/SKILL.md)                 | Before any claim that something works or is done                    |
| [orchestration](.agents/skills/orchestration/SKILL.md)               | Splitting or delegating work                                        |
| [integration](.agents/skills/integration/SKILL.md)                   | Combining branches; connecting a component                          |
| [documentation](.agents/skills/documentation/SKILL.md)               | Docs, specs, ADRs, status                                           |
| [React](.agents/skills/react-best-practices/SKILL.md)                | React/Next fetching, render and performance (vendored)              |
| [composition](.agents/skills/composition-patterns/SKILL.md)          | Components, variants and composition (vendored)                     |
| [Postgres](.agents/skills/supabase-postgres-best-practices/SKILL.md) | Schema, migrations, queries, vector search, locks (vendored)        |

A small pinned subset of [pstack](docs/development/skills.md#pstack) is vendored for runtimes without its official plugin. Skills are cross-agent Markdown. Upstream advice, pstack included, cannot override local-only inference, private networking, approval policy, the commit/push/merge rules, TanStack Query choice or the issue scope. Preserve pinned files and licenses; update through a GitHub issue and refresh the [skill lock](docs/development/skills.md).

GitHub is the task/progress tracker; STATUS/PLAN summarize it. New implementation uses issue-linked branches and PRs. Explicit owner authorization to commit/push or create GitHub tasks in a development session satisfies that development action's approval; it does not relax runtime side-effect approvals. Commits on an issue branch have standing authorization (see Working process); never push without explicit authorization. The owner authorized the initial baseline publication in issue #1's session.
