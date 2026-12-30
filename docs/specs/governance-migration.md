# Governance migration

Tracking: [#141](https://github.com/agthumoe/solid-lamp/issues/141). Decision: [ADR 0008](../adr/0008-local-gates-and-portable-agents.md).

## Scope

One governance source with adapters per runtime, project skills and subagents, pinned pstack, MCP templates, worktree and handoff policy, local quality gates, and retirement of hosted CI.

## Not covered

`docs/AETHERION_V2_MASTER_PLAN.md` and a migration ADR were cited as inputs, but neither is in the repository. Ownership of tasks, schedules, approvals and conversations between Core, Paperclip, OpenClaw and n8n is therefore not defined here, and no rule assumes it.

## Acceptance

- Each hosted `compliance` step has a local equivalent, shown to pass and to block.
- Vendored skill hashes that existed before are unchanged. New ones are pinned, licensed and hashed.
- An edited or stray adapter, an unlocked skill, a missing hook or a gate bypass fails `pnpm docs:check`.
- Branch protection drops only the hosted status check.

## Verification

Run on 2026-12-28 on the development host (Node 24.22.3, pnpm 11.17.0 through corepack, Docker 29). Base commit `7a5f4ad`.

| Check                                     | Result                                             |
| ----------------------------------------- | -------------------------------------------------- |
| Baseline `pnpm check` before any change   | Pass, 35 s                                         |
| `pnpm verify` on the finished tree        | 25 of 25 steps pass, about 18 s                    |
| Integration suite in throwaway containers | 44 tests pass, 0 skipped, no container left behind |
| Three existing vendored skills            | Files and lock entries unchanged                   |
| Generated Codex agents and MCP template   | Parse as TOML                                      |

Hook behavior, tested with real `git commit` and `git push` in disposable clones with local remotes:

| Case                                                                           | Result                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------- |
| Commit of the whole migration                                                  | Accepted                                    |
| Unformatted staged file                                                        | Formatted, then accepted                    |
| Lint error; edited agent adapter; changed vendored skill; commit on `main`     | Each refused                                |
| Push with an untracked file; push of a commit that is not HEAD; push to `main` | Each refused                                |
| Push without Docker; push with a failing unit test                             | Each refused, naming the failed step        |
| Clean push                                                                     | Accepted after 25 of 25 steps               |
| New worktree before `pnpm install`                                             | **Hooks missing, and Git gives no warning** |

The first attempt at the hook tests was discarded: an offline install had failed in the clones, so no hooks were active.

Not verified:

- Discovery of the skills and subagents inside live Claude Code, Codex, Antigravity or Gemini CLI sessions, and installation of the pstack plugin. The formats follow vendor documentation read on 2026-12-28.
- The MCP templates against a live client.
- `pnpm run deps:audit` fails: 1 critical and 3 high advisories, all present before this change. It is not part of the push gate, as it was never a required hosted check.

## Local verification transition

On 2026-12-30 the owner authorized disabling GitHub Actions. The push gate passed all 27 steps on `1cafd8d`. The hosted checks were still queued when Actions was disabled, so a same-commit comparison was unavailable. The sole required status check was removed. GitHub confirmed that PR requirements, administrator enforcement and conversation resolution remain enabled, with force pushes and deletion disallowed. PR #149 merged as `505b168`. The follow-up removes the workflow files. Run the dependency audit locally after lockfile changes and weekly.

## Adaptive development sessions (#141, 2026-12-30)

Keep the native lead and one orchestration skill. A local edit needs only a developer and checks. A contract change needs design and independent review. Consequential work also needs specialist evidence and owner approval. Test missing roles, unavailable skills, tool limits and adapter drift. Preserve application behavior, hosted checks pending transition, existing pins and the local-only inference boundary.

Evidence on 2026-12-30 with Node 24.22.1 and pnpm 11.17.0 on the #141 worktree:

- Baseline `pnpm check` passed with loopback. The updated tree passed all 25 steps of `pnpm verify`, including disposable integration services. Seven adapter tests passed, including a previously missed secondary skill.
- Codex 0.180.0 reported 22 repository skills with zero discovery errors via app-server skills/list. Native architect and reviewer sessions read assigned guidance. Claude Code 2.1.358 listed six roles in /context and 14 skills in /skills with project settings. No Claude model task, plugin installation, live Gemini or Antigravity delegation tested.
- A read-only routing exercise classified a local typo as direct work plus checks and a shared migration as design, implementation, independent review and verification. Irreversible changes additionally require specialist review and human approval. No concurrent application writers were started.
- `pnpm run deps:audit` failed separately with one critical and three high advisories in cross-spawn and body-parser, 14 moderate and six low. No dependency change. Four scoped no-control-regex directives cover intentional control character handling. No TypeScript ignores found.

## Independent validation (#141)

Separate captured native outputs from deterministic fixture checks. Verify isolation using disposable worktrees. Restrict reviewer tools, reject unresolvable skill preloads and protect synchronization destinations. Keep hosted checks and dependencies unchanged.
