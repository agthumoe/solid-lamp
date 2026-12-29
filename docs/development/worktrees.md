# Git worktrees

One writing agent, one issue, one branch, one worktree. Read-only agents can share a checkout.

## Create

```bash
git fetch origin
git worktree add .worktrees/<issue>-<name> -b <type>/<issue>-<name> origin/main
cd .worktrees/<issue>-<name>
corepack pnpm install --frozen-lockfile
test -x .husky/_/pre-push   # hooks are per worktree; Git skips missing hooks without a warning
```

`.worktrees/` is git-ignored. A runtime that manages its own worktrees may use its own path, such as `.claude/worktrees/`; the other rules still apply.

## Work

- Before each edit session and commit, check `pwd`, `git branch --show-current` and `git status --short`. Stop if they are not the assigned ones.
- Write only inside the assigned paths. Ask the integration owner for changes to shared files.
- Do not switch, clean, reset or commit in another agent's worktree. Do not share a writable `node_modules`.
- Update a branch by merging `origin/main` in its own worktree, then run `pnpm verify`. Do not rewrite pushed history.
- `git stash` is shared by all worktrees. Commit to your branch instead.

Worktrees isolate files only. The GPU, Ollama, Docker, ports, databases and `.env` are shared by the whole host. Hold the lease for live model work: `flock -n /tmp/aetherion-ollama-workbench.lock <command>`. It protects only callers that use it.

## Remove

After the PR is merged or the owner abandons it:

1. Run `git status --short --ignored` in the worktree and look at anything uncommitted or untracked.
2. Confirm the branch's commits are on the remote.
3. Run `git worktree remove <path>`. If it refuses, find out why; use `--force` only with the owner's agreement.

Never delete a worktree you did not create without asking its owner.
