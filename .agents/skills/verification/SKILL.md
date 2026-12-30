---
name: verification
description: Prove that work in this repository is complete before saying so. Use before claiming a fix, a passing gate, a commit, a push or a finished task.
---

# Verification

No completion claim without fresh evidence from the exact tree being described.

1. List each claim you are about to make.
2. Choose the command or observation that would show it false.
3. Run it now, on that tree. Read the exit code, counts, skips and warnings.
4. Exercise the real artifact, not only a proxy: call the route, run the hook, open the file.
5. For a guard, prove the refusal as well as the success.
6. Report exactly: command, result, commit and any uncommitted changes, and what was skipped or not checked.

`pnpm verify` runs the full gate ([quality gates](../../../docs/development/quality-gates.md)). Hooks are mandatory: never use `--no-verify`, `HUSKY=0`, or a changed `core.hooksPath`. If a hook fails, fix the cause or report the blocker.

"Should pass", an earlier run, or another agent's report is not evidence.

Related: [prove it works](../principle-prove-it-works/SKILL.md).
