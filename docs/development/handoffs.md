# Agent handoffs

Another agent, from any vendor, must be able to continue from the repository and GitHub alone. Chat history and private agent memory do not count.

## Before you stop

1. Commit finished work to the task branch, if the owner has authorized commits. Otherwise say that it is uncommitted and where.
2. Update the state file you own: `docs/STATUS.md`, or your workstream's `STATUS.md` and `PLAN.md`.
3. Comment on the issue with the block below.

```text
Issue / branch / worktree:
Commit tested:
Done:
Not done:
Verification: <command> → <result>, skipped: <what and why>
Decisions made, and by whom:
Blocked on:
Next action:
```

## When you pick up

1. Read `AGENTS.md`, STATUS, the issue and its latest handoff.
2. Check the claims against Git and GitHub. Commits and issue state win over prose.
3. Re-run the narrowest check that shows the starting state is good.
4. Claim the task on the issue before you edit.

## Between a lead and a subagent

- **Brief:** goal, issue, allowed paths, inputs, constraints, acceptance, checks, return format.
- **Return:** results with evidence, files changed, and what was not checked.
- The lead verifies the decisive claims before relying on them. A subagent's report is never the owner's approval.

Keep secrets, private notes and raw logs out of handoffs. This repository is public.
