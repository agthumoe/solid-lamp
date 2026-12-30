---
name: debugging
description: Find the root cause of a bug, failing test, flaky check or unexpected runtime behavior in this repository before changing code.
---

# Debugging

1. Reproduce it. Record the exact command, commit and output.
2. Read the whole error. Check recent commits that touched the path.
3. Trace back to the first wrong state. At each process boundary (api, inference, worker, Redis, Postgres, Ollama) record what went in and what came out.
4. Test one hypothesis at a time with the cheapest observation that could refute it.
5. Fix the fault where it starts. A guard is a fix only when the state it handles is legitimate.
6. Add the regression test, watch it fail without the fix, then pass with it.
7. Search for the same fault elsewhere.

After three failed fixes, stop and question the design with the owner.

**Stuck command or test:** do not keep waiting. Cancel it with its children, then read its last output to see which step or test it stopped in. Usual causes here: a VPN that blocks local network traffic (containers start but never answer), Docker or Ollama not running, a held GPU lease, a prompt waiting for input, or a handle left open by a test. Fix the cause, then rerun with a time limit.

Local aids: `pnpm run doctor` is read-only; request and job IDs correlate logs ([operations](../../../docs/development/operations.md)). Do not log prompts, note text or secrets to debug. For a flaky test, find the race; do not add a retry or sleep.

Related: [fix root causes](../principle-fix-root-causes/SKILL.md), [why it is this way](../why/SKILL.md).
