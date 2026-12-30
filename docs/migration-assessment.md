# Aetherion 2.0 — Migration assessment (Task A)

**Issue:** [#153](https://github.com/agthumoe/solid-lamp/issues/153) · **Date:** 2026-12-30 · **Scope:** assessment and docs only, no implementation.

This reconciles the owner's [2.0 master plan](AETHERION_V2_MASTER_PLAN.md) against the repository as it actually stands. It is the Prompt 1 deliverable the master plan asks for (migration ADR, current inventory, plan/issue reconciliation). Per master-plan §13, running a prompt is **not** acceptance: each item below is judged against real code, merged history, and exact-commit evidence. No completed phase is restarted.

Decision record: [ADR 0011](adr/0011-adopt-2.0-master-plan-as-target.md).

## 1. Framing: two numbering systems

The repository has always worked in **Phases 0–8** ([PLAN.md](PLAN.md)). The master plan, added 2026-12-30 ([#154](https://github.com/agthumoe/solid-lamp/issues/154)), introduces a **Prompt 1–8** roadmap (§13). These are different axes:

- The repo's Phases 0–8 are a bottom-up build order (environment → brain → agents → dashboard …). Phase 0 and Phase 1 are owner-accepted; Phase 2 (Brain) is in flight.
- The master plan's Prompts 1–8 are a migration/governance order laid over that work.

The owner reports running prompts 1–4. The table below maps each to what is actually merged. The master plan is the **target**; it does not retroactively redefine accepted phases.

## 2. Prompt 1–4 reconciliation (evidence-based)

| Prompt | Master-plan scope                                                                        | State                                                                                                                                                                                                  | Evidence                                                                                                                                                                                                                                                                                                                                                             | Gaps                                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1**  | Architecture migration + repo audit; migration ADR, inventory, plan/issue reconciliation | **Was unformalized; this document + [ADR 0011](adr/0011-adopt-2.0-master-plan-as-target.md) are it.** The master plan arrived after the mapped work, so no migration ADR/inventory existed before now. | master plan merged [#154](https://github.com/agthumoe/solid-lamp/issues/154); prior ADRs 0001–0010 describe the existing system, not a 2.0 migration                                                                                                                                                                                                                 | None once this lands; keep it current as later prompts proceed                                                                                                                                    |
| **2**  | Governance, portable skills, cross-runtime, Husky gates, retire hosted CI/CD             | **Largely done.**                                                                                                                                                                                      | [ADR 0008](adr/0008-local-gates-and-portable-agents.md), [governance-migration spec](specs/governance-migration.md), Husky `.husky/`, GitHub Actions retired (PR [#149](https://github.com/agthumoe/solid-lamp/issues/149), [#150](https://github.com/agthumoe/solid-lamp/issues/150)); `pnpm agents:sync` adapters                                                  | Cross-model trials untested; application-layer enforcement phased (AGENTS status line)                                                                                                            |
| **3**  | Hybrid local/cloud routing with typed policy decisions                                   | **Implemented with tests.**                                                                                                                                                                            | `packages/execution` (contracts, policy incl. `policy/route.test.ts`, executor, registry, runtimes, testing); [ADR 0009](adr/0009-policy-aware-execution-router.md); [execution-router spec](specs/execution-router.md); `config/runtimes.yaml`, `config/models.yaml`, `config/catalog.yaml`; landed under [#142](https://github.com/agthumoe/solid-lamp/issues/142) | Runtime domain-role bindings and disclosed fallback still deferred to Phase 3/7 (#5/#9); no live cross-runtime routing exercise beyond fixtures yet                                               |
| **4**  | Paperclip as control plane; canonical agent org; runtime adapters; task lifecycle        | **Substantial; verified in part.**                                                                                                                                                                     | `scripts/paperclip/{render,apply,organization}.ts`, `config/organization/organization.yaml`, `apps/paperclip-worker`, [ADR 0010](adr/0010-paperclip-control-plane.md), [paperclip-control-plane spec](specs/paperclip-control-plane.md); live checks on a throwaway instance (approvals, budget stop, Codex task, multi-agent workflow)                              | **Role registry does not match master-plan §6** (see §4); residual sandbox-override risk is upstream-only; Gemini/Antigravity set up 2026-12-30 but no live task run yet; Prompts 5–8 not started |

Summary: Prompts 2–4 are real merged work with specific, named gaps — not restarts. Prompt 1 existed only implicitly; this assessment closes it.

## 3. Current inventory vs the target architecture map

AGENTS.md's architecture map is labelled **target**. Actual tree today:

| Area        | Present                                                                                                   | In the target map but absent                                         |
| ----------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `apps/`     | `api`, `inference`, `mcp`, `worker`, `paperclip-worker`                                                   | `web` (Next.js dashboard — Phase 4), `channels` (WhatsApp — Phase 6) |
| `packages/` | `brain`, `db`, `execution`, `llm`, `shared`                                                               | `agents` (LangGraph graphs/personas — Phase 3)                       |
| `config/`   | `catalog.yaml`, `models.yaml`, `inference-clients.yaml`, `runtimes.yaml`, `sources.yaml`, `organization/` | `schedules.yaml` (Phase 6); `agents/` personas (Phase 3)             |

So the hybrid-runtime and control-plane layers (Prompts 3–4) exist, while the agent-core, dashboard, and channel layers (repo Phases 3, 4, 6) are still ahead. The master plan's target ownership table (§3) is consistent with this; nothing merged contradicts it.

## 4. Agent role gap — master-plan §6 vs `config/organization/organization.yaml`

The master plan names ~25 roles across five groups; the current org defines 20 agents (13 in **Aetherion**, 7 in **Aetherion Personal**) with a delivery-crew taxonomy. This is the largest open divergence for Prompt 4.

| Group        | Master plan §6                                                                                                          | In the org today                                                                                           | Missing / divergent                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Executive    | Chief of Staff, Personal Executive Assistant                                                                            | CEO                                                                                                        | **Chief of Staff** (central to §7 workflow) and **Personal Executive Assistant** absent                                            |
| Management   | Product Manager, Project Manager, Engineering Manager, Business Analyst                                                 | Engineering Manager, Research Manager                                                                      | Product Manager, Project Manager, Business Analyst absent                                                                          |
| Engineering  | Solution Architect, Frontend, Backend, UI/UX, Database, Infrastructure, DevOps, QA, Security, Independent Code Reviewer | Architect, Implementer, Tester, Debugger, Reviewer, Security Reviewer, Verifier, Integrator, Documentarian | Generic delivery crew; the plan's per-discipline engineers (Frontend/Backend/UI-UX/Database/Infrastructure) are not distinct roles |
| Personal ops | Email, Calendar, Notification, Daily Briefing, Knowledge Manager                                                        | Concierge, Librarian, Planner, Inbox, Finance, Coach, Sentinel                                             | No Daily Briefing agent; Finance/Coach/Concierge are extras not in §6                                                              |
| Research     | Research Analyst, Technology Intelligence, Career Opportunity, Immigration Monitoring                                   | Research Manager, Researcher                                                                               | The three specialised research agents absent                                                                                       |

Reconciling this (rename/add roles, or amend §6 to match intent) is itself a Prompt-4 follow-up and should be a tracked decision, not silently changed.

## 5. Open issues and follow-ups

- **Phase 2 (Brain)** still open: #89, #90, #93, #94, #98, #99 (token calibration, selection backfill, real-vault eval, long-chunk embedding comparison). Real-vault ingestion stays gated on owner approval and the backup/restore smoke test.
- **#144 (Paperclip)** stays open: role-registry gap (§4), the upstream sandbox-override residual risk, and the Gemini live-task verification.
- **Gemini/Antigravity**: runtime installed and subscription sign-in connected (2026-12-30, non-paid, code company only); no live task run yet. Supervised-only on this host (no sandbox driver).
- **Prompts 5–8** (OpenClaw, n8n, shared knowledge/security hardening, end-to-end) are not started; they align with repo Phases 3–8.

## 6. What needs the owner

- A decision on the §6 role registry (adopt the plan's taxonomy, or amend §6).
- Where to run the first live Gemini task (throwaway vs. supervised real instance).
- Real-vault ingestion approval remains the gate for Phase 2 acceptance.

Nothing in this assessment changes code or configuration. It records state; the follow-ups above are tracked separately.
