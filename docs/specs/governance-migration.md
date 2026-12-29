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

## Remaining steps, in order

1. Push the branch with the hosted workflows still present, and compare the hosted `compliance` result with `pnpm verify` on the same commit.
2. Remove `.github/workflows/checks.yml` and `audit.yml` in a second commit.
3. Remove only the required `compliance` status check from `main`. Read the protection back and confirm that the pull request, conversation, administrator, force-push and deletion rules are unchanged.
4. The owner merges.
