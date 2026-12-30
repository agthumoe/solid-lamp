---
name: testing
description: Write, fix or judge tests in this repository. Use when behavior changes, a bug needs a regression test, or a suite fails or skips.
---

# Testing

Standard: [testing strategy](../../../docs/development/testing.md).

- Test behavior through public functions. A test must fail when the behavior breaks and survive an internal refactor.
- A bug fix starts with a test that fails for the reported reason. Show that failure.
- Use fakes that honor the contract, including its errors. Inject clocks and IDs. No network, live Ollama, real vault or private data.
- Cover each error branch. Approvals, tools and untrusted content also need replay, expiry, tampering and injection cases.
- `node:test` is the current runner. Name files `*.test.ts`, colocated; integration tests are `*.int.test.ts`.

| Need | Command |
| --- | --- |
| One suite | `pnpm test:<area>` |
| All unit suites | `pnpm test` |
| Integration, throwaway containers | `pnpm test:int:local` |
| Everything the push gate runs | `pnpm verify` |

Run suites with a time limit. Cancel and diagnose a stuck one; do not wait for it ([time limits](../../../docs/development/quality-gates.md#time-limits)).

A skipped test is not a pass. Report skips with their reason; the push gate rejects skipped integration tests.

Related: [test-first bug fixing](../tdd/SKILL.md), [test behavior](../principle-test-behavior-not-implementation/SKILL.md). Where those allow omitting a regression test, this repository still requires one, or a recorded reason.
