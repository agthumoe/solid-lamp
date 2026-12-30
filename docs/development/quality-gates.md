# Local quality gates

Tracking: [#141](https://github.com/agthumoe/solid-lamp/issues/141). Decision: [ADR 0008](../adr/0008-local-gates-and-portable-agents.md). These local hooks are bypassable. GitHub Actions is disabled. Run verification locally before publishing changes. TypeScript runs directly under Node 24, with no separate build artifact.

| Gate                | Runs                                                                                                                      | Typical time   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `.husky/pre-commit` | Refuses commits on `main`; ESLint and Prettier on staged files (lint-staged); docs, skills and agent drift; source policy | Seconds        |
| `.husky/pre-push`   | Everything in `pnpm verify`, on the exact commit being pushed                                                             | Under a minute |
| `pnpm verify`       | Lockfile check, every step of `pnpm check`, and `pnpm test:int` on throwaway containers                                   | Under a minute |

The push gate reads its steps from the `check` script, so a new `pnpm check` step joins it automatically. Steps run in parallel, at most four at once, and all failures are reported.

## How it matches the hosted job

| Hosted `compliance` step                                    | Local equivalent                                                                               |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Clean checkout of the pushed commit                         | Push refused when the tree is dirty, has untracked files, or HEAD is not the pushed commit     |
| `pnpm install --frozen-lockfile`                            | `--frozen-lockfile --lockfile-only` check. Run a full install yourself after changing branches |
| `pnpm check`                                                | The same commands, expanded from `package.json`                                                |
| Postgres and Redis service containers                       | The same image digests on free loopback ports, removed afterwards                              |
| `pnpm test:int`                                             | Same command. A skipped test fails the gate                                                    |
| Weekly and on-change `pnpm run deps:audit` (never required) | Run by hand when the lockfile changes and at least weekly; record the result                   |

**What is weaker.** Results are self-reported: GitHub no longer checks anything before a merge. The machine is not a fresh environment, and a contributor without the hooks is not stopped. So each PR records the tested commit and the `pnpm verify` result, and whoever merges runs `pnpm verify` on the branch merged with current `main`.

## Setup

`pnpm install` activates the hooks through the `prepare` script. Git silently skips hooks that are missing, so check every new clone and worktree:

```bash
corepack pnpm install --frozen-lockfile
test -x .husky/_/pre-push && git config core.hooksPath   # must print .husky/_
```

The hooks need Node 24, corepack and a running Docker engine. They do not need `pnpm` on PATH, but `pnpm check` and other nested scripts do: run `corepack enable pnpm` once. If a GUI client cannot find Node, load your version manager in `~/.config/husky/init.sh`.

## Time limits

Nothing in the gate may wait forever. A step that reaches its limit fails with `STUCK: cancelled after …` and its last output, and every process it started is stopped. The other steps still run.

| What                                   | Limit     | Set in                                                       |
| -------------------------------------- | --------- | ------------------------------------------------------------ |
| One gate step                          | 2 minutes | `STEP_TIMEOUT_MS` in `scripts/gates/run-steps.ts`            |
| The integration suite                  | 3 minutes | `scripts/gates/integration.ts`                               |
| Containers becoming ready              | 1 minute  | same                                                         |
| Containers answering from the host     | 5 seconds | same; a VPN that blocks local traffic fails here             |
| Starting a container (may download it) | 5 minutes | same                                                         |
| One test                               | 1 minute  | `--test-timeout` in `package.json`; 2 minutes for `test:int` |

The slowest step takes about 15 seconds, so reaching a limit means stuck, not slow. The per-test limit names the stuck test, but a test file that leaves a socket, timer or process open can keep running after it. Inside the gate the step limit ends it. When you run a suite directly, set a limit on the command yourself, for example `timeout 120 pnpm test:llm`.

## Rules

- When a step is stuck, find the cause. Raise a limit only with evidence that the step was still progressing.
- Never use `--no-verify`, `HUSKY=0`, a changed `core.hooksPath` or an edited hook to get past a failure. This applies to people and agents.
- If a gate fails, fix the cause. If the cause is outside your task, stop and report it as a blocker.
- Docker being unavailable fails the push gate. Start Docker; do not skip the integration tests.
- Weakening or removing a check needs its own issue and the owner's approval.

## Recovery

With owner approval, restore the workflow files, enable GitHub Actions, verify a successful run and restore the required `compliance` check on `main`. The workflows remain in Git history.
