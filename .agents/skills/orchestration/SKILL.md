---
name: orchestration
description: Route every Aetherion engineering request at intake. Select work by risk, delegate independent slices and own integration, review and delivery.
---

# Lead session

Own the objective, scope, acceptance examples, dependency order, integration and final evidence. Use native tasks and messages. Reclassify when risk changes. For read-only requests perform just the requested work.

| Risk | Minimum route for changes |
| --- | --- |
| Simple, isolated and reversible with a decisive local check | Act as developer in this session, run automated checks |
| Moderate, new behavior with edge cases inside one boundary | Developer, independent reviewer, verification |
| Complex, shared contract or uncertain design | Architect before dependent implementation, developer, independent reviewer, verification |
| Critical, authority, private data or irreversible effects | Complex route plus relevant specialists, verification and human approval before acceptance or any protected action |

The developer is `implementer`. Follow dependencies, parallelize independent checks and avoid duplicate investigations. Never substitute self-review for required independence. If a named role is unavailable, give a fresh independent session the canonical role and skill paths with equivalent permissions. Report the fallback. If independence or a required skill is unavailable, stop that stage and seek human review. Never escalate to a paid provider implicitly.

## Select the work

- Investigation — trace entry to state and output, consult history for intent, distinguish observation from inference.
- Bug — use debugging, reproduce, isolate the first bad state and prove the regression.
- Feature — specify an observable example, model invariants, use testing then implementation in small passing slices.
- Refactor — characterize behavior, delete redundant layers, migrate callers and preserve external contracts.
- Architecture — use architecture, map boundaries, data owners, failure paths and rollback.
- Performance — record workload, versions and baseline, profile, repeat under identical conditions and check correctness.
- Security — map untrusted inputs, permissions and egress with security-reviewer. Exercise denial and replay.
- Migration — inventory consumers, rehearse backfill, retry, interruption and recovery on fixtures before cutover.
- Review — use reviewer on actual diff and affected callers. Use comment-reviewer only for disputed comments or bypasses.
- Delivery — integrate in dependency order, rerun decisive checks on the combined tree with verification, disclose skips and honor approval gates.

## Delegate only useful work

Use a bounded swarm for disjoint investigations or packages, an arena of two independent proposals only for real uncertainty, or interrogation by an independent critic for high-risk assumptions. Agree criteria before comparing. Start at most three children at once, no recursive delegation. Stop when the evidence decides the question.

Give each child objective, issue, allowed files, context, skill paths to read, acceptance, expected output, time limit and commands. Require results with evidence, files inspected or changed, skills used, checks and skips, risks, blockers and next action. No child may expand scope or approve actions. Supply shell-free reviewers the diff, caller context and check outputs. The lead or isolated verifier runs requested checks. Freeze contracts and reserve shared files for the lead. Each writer needs a distinct issue, branch and [worktree](../../../docs/development/worktrees.md). Serialize shared services and hold the GPU lease for live inference.

## Converge

Apply [review](../review/SKILL.md). The lead reproduces and adjudicates conflicting claims. Block only verified correctness, security or acceptance violations including mandatory standards. Style is advisory. Allow two correction rounds by default, recheck affected paths only and stop early when satisfied. Report remaining serious findings as blockers.

**Correct** recurring failures at their source, first through structure, then types, tests, lint or boundary validation. **Reflect** at handoff by checking that the safeguard fails on the old mistake, deleting redundant guidance and recording only durable decisions in the existing handoff.
