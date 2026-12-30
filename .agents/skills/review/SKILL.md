---
name: review
description: Review a diff, branch or pull request in this repository, or respond to review findings. Use before pushing finished work and before merge.
---

# Review

The reviewer is not the author. In a single-agent session, say that the review was a self-review.

1. Read the issue, the spec, then the assigned diff including relevant uncommitted and new files.
2. Correctness first: wrong results, races, partial failure, cancellation, retries, idempotency, error mapping.
3. Then boundaries: dependency direction, contracts, state ownership, migration locks and recovery ([handbook](../../../docs/development/README.md)).
4. Then [security](../security/SKILL.md) for anything it covers.
5. Then tests: would they fail without the change?
6. Confirm each finding by a traced path or isolated execution evidence. Ask the lead for missing evidence. Drop what you cannot support.

Report the most severe first: file, symbol and line, failing scenario, evidence, suggested direction. Leave out style that Prettier and ESLint own. Say what you did not check.

**Receiving findings:** reproduce each one before changing code, answer with evidence when you disagree, and re-run the affected checks. Never claim an independent review that did not happen.
