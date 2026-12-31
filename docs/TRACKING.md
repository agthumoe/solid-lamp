# GitHub plan and progress

Repository: https://github.com/agthumoe/solid-lamp. Task tracking uses issues/phase milestones; STATUS and PLAN summarize facts and handoffs. See [delivery standards](development/delivery.md).

| Phase / work                                     | GitHub task                                               | Status / dependency                                                                                                   |
| ------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Handbook, project skills and initial publication | [#1](https://github.com/agthumoe/solid-lamp/issues/1)     | Delivered; pushed baseline and green CI, final evidence in the issue                                                  |
| 0 — Models and acceptance                        | [#2](https://github.com/agthumoe/solid-lamp/issues/2)     | Accepted 2026-10-15; closed                                                                                           |
| 1 — Scaffold/foundations                         | [#3](https://github.com/agthumoe/solid-lamp/issues/3)     | Accepted 2026-10-18; closed                                                                                           |
| 2 — Brain/recovery                               | [#4](https://github.com/agthumoe/solid-lamp/issues/4)     | In progress. Code merged; #89, #90, #93, #94, #98 and #99 are open                                                    |
| 3 — Agents/API/approvals                         | [#5](https://github.com/agthumoe/solid-lamp/issues/5)     | Phase 2                                                                                                               |
| 4 — Dashboard/frontend                           | [#6](https://github.com/agthumoe/solid-lamp/issues/6)     | Phase 3                                                                                                               |
| 5 — Graph/workflows                              | [#7](https://github.com/agthumoe/solid-lamp/issues/7)     | Phase 4                                                                                                               |
| 6 — Background/WhatsApp                          | [#8](https://github.com/agthumoe/solid-lamp/issues/8)     | Phase 5                                                                                                               |
| 7 — Domain agents                                | [#9](https://github.com/agthumoe/solid-lamp/issues/9)     | Phase 6; one agent spec/task at a time                                                                                |
| 8 — Operational hardening                        | [#10](https://github.com/agthumoe/solid-lamp/issues/10)   | Phase 7                                                                                                               |
| Governance migration and local gates             | [#141](https://github.com/agthumoe/solid-lamp/issues/141) | In review; see the [spec](specs/governance-migration.md)                                                              |
| Handbook compliance enforcement                  | [#13](https://github.com/agthumoe/solid-lamp/issues/13)   | PR #14; current quality gates pass (19 regression groups); main protection verified; final merge/CI evidence in issue |
| CI bootstrap refresh                             | [#12](https://github.com/agthumoe/solid-lamp/issues/12)   | Official Node 24 action revisions and Ubuntu 24.04 pinned; CI evidence in issue                                       |
| Remaining benchmark acceptance/CLI findings      | [#11](https://github.com/agthumoe/solid-lamp/issues/11)   | Fixed by #13; regression tests and required CI verify acceptance                                                      |

Each phase has its own GitHub milestone. Split an epic into bounded implementation tasks before starting its phase; each child needs acceptance and tests. These tasks are plans, not claims that the application features are implemented. Changing task status or resolving owner decisions must also update the local handoff.

## Aetherion 2.0 master-plan reconciliation

The owner's [2.0 master plan](AETHERION_V2_MASTER_PLAN.md) ([#154](https://github.com/agthumoe/solid-lamp/issues/154)) is the canonical target. Its Prompt 1–8 roadmap is a migration axis laid over the repo's Phases 0–8 (build order); see the [migration assessment](migration-assessment.md) and [ADR 0011](adr/0011-adopt-2.0-master-plan-as-target.md). Prompts 1–4 are reconciled against merged work by evidence (Prompt 1 = the assessment; 2 = #141; 3 = #142; 4 = #144, with gaps). Prompts 5–8 are not started.

- [#153](https://github.com/agthumoe/solid-lamp/issues/153): Task A — migration assessment and ADR 0011; delivered (PR #155).
- [#156](https://github.com/agthumoe/solid-lamp/issues/156): doc/tracking reconciliation and runtime discovery of the master plan; this work.
- [#157](https://github.com/agthumoe/solid-lamp/issues/157): agent role registry (§6) vs `organization.yaml` — **owner decision pending**; blocks full Prompt-4 sign-off.
- [#158](https://github.com/agthumoe/solid-lamp/issues/158): Gemini/Antigravity adapter env hardening (`SUBSCRIPTION_ONLY` in `render.ts`).
- [#160](https://github.com/agthumoe/solid-lamp/issues/160): Prompt 5 — adopt external [OpenClaw](https://github.com/openclaw/openclaw) as owner-facing gateway (Telegram); design proposed ([ADR 0012](adr/0012-openclaw-conversational-gateway.md), [spec](specs/openclaw-gateway.md)). Awaiting owner approval; install + pairing gated.
- Structural target-map gaps (`apps/web`, `apps/channels`, `packages/agents`, `config/schedules.yaml`, `config/agents`) are tracked under the phase epics #5 (Phase 3), #6 (Phase 4) and #8 (Phase 6); not duplicated here.

## Retained portfolio and domain workflow tasks

- [#17](https://github.com/agthumoe/solid-lamp/issues/17): deliver [domain-agent plan](specs/domain-agent-plan.md) and ADR 0004; planning only.
- [#15](https://github.com/agthumoe/solid-lamp/issues/15): license/provenance, local compatibility and comparative domain evaluation; closed; the owner declined the candidates (#47) and the research is retained.
- Foundation/source/orchestration implementation attaches to #3/#4/#5; domain-agent child tasks attach to #9 after preceding phase gates. All existing model artifacts/roles are retained; activation is separately gated.

## Parallel workbenches

- [#19](https://github.com/agthumoe/solid-lamp/issues/19): coordination/setup only; [ownership and Claude handoff](workstreams/README.md).
- [#20](https://github.com/agthumoe/solid-lamp/issues/20): Claude specialist research/domain evaluation design; delivered in merged PR #26, review resolved.
- [#21](https://github.com/agthumoe/solid-lamp/issues/21): Codex catalog/routing/scheduler design; delivered in merged PR #23, reviews resolved.
- Runtime implementation/live evaluation remain separately tracked and phase-gated. Shared-file integration requires its own issue/branch.

- [#24](https://github.com/agthumoe/solid-lamp/issues/24): Phase 0 routing fixture integrity diagnostics; merged PR #25, reviews resolved; 51 routing cases and 15 diagnostic groups.

## Combined-main audit and remaining evaluation tasks

- [#29](https://github.com/agthumoe/solid-lamp/issues/29): merged-main audit and shared handoff reconciliation; no runtime/config/model changes.
- [#30](https://github.com/agthumoe/solid-lamp/issues/30): domain schema-v2 fixture diagnostics; merged PR #37 (17 diagnostic groups, 180 cases), Claude cross-review resolved.
- [#31](https://github.com/agthumoe/solid-lamp/issues/31): artifact pinning and local comparison; gated by per-candidate provenance/license/scope and qualified review. #15 remains open.
- Review #27/PR #28 is merged; all reviewed PRs #23/#25/#26/#28 are integrated. Historical task-local handoffs retain their delivery-time snapshots.

## Round 2 (integrated)

[Assignments/ownership](workstreams/round2/README.md), [boundary v1](workstreams/round2/CONTRACT.md). Setup #33. Codex #30 domain fixture diagnostics (PR #37) and Claude #34 artifact/evaluation readiness (PR #36) were cross-reviewed and merged; integration #38 applied the shared protocol/evidence changes requested in #34. Live #31 stays gated; #15 remains open.

## Round 3 (integrated)

[Assignments](workstreams/round3/README.md), [boundary](workstreams/round3/CONTRACT.md). Coordination [#40](https://github.com/agthumoe/solid-lamp/issues/40). Codex [#41](https://github.com/agthumoe/solid-lamp/issues/41): [Phase 0 role and hardware decision packet](workstreams/round3/codex/owner-decision-packet.md) (PR #45). Claude [#42](https://github.com/agthumoe/solid-lamp/issues/42): [domain candidate and adoption-gate checklist](workstreams/round3/claude/decision-checklist.md) (PR #44). Both were cross-reviewed and merged; #40 integration applied the #42 shared corrections (S1 protocol-aligned context sentence; S2 pinned-revision verification wording). Next is owner decisions: #2 role/context and D1–D10. Phase 0 and #31 stay gated.
