---
name: no-comments
description: Write self-explanatory application code and review changed comments, TODOs and tooling suppressions.
---

Inspect the assigned diff, including staged and new files, and the enclosing symbols. Leave unrelated history alone.

- Flag restatements, banners, dead code, untracked TODO/FIXME, generated filler and explanations of avoidable workarounds.
- Preserve legal notices, public contracts, external constraints, safety information, relevant standards and necessary directives. Check the exact rule and narrowest scope before changing suppressions, including TypeScript ignores. Run the affected tool.
- The reviewer returns severity, file and symbol, failure or policy evidence and a proposed correction. Only the developer edits. Identify what the comment compensates for, clarify names, types or control flow, encode the invariant in a test or guard, remove redundant prose and rerun behavior checks.
