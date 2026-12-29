import assert from 'node:assert/strict';
import test from 'node:test';

import { err } from '@aetherion/shared';
import { z } from 'zod';

import type { InferenceTaskInput } from '../contracts/inference-task.ts';
import {
  createRuntimeRegistry,
  runtimeError,
  type InferenceRunOptions,
  type Runtime,
} from '../registry/runtime.ts';
import {
  mockAgentRuntime,
  mockDescriptor,
  mockInferenceRuntime,
  textOutput,
} from '../testing/mock-runtimes.ts';
import { createExecutor, type ExecutorDeps } from './execute.ts';
import type { RoutingTrace } from './trace.ts';
import { createMemoryLedger } from './usage.ts';

const setup = (runtimes: readonly Runtime[], extra: Partial<ExecutorDeps> = {}) => {
  const traces: RoutingTrace[] = [];
  const usage = createMemoryLedger();
  const executor = createExecutor({
    registry: createRuntimeRegistry(runtimes),
    usage,
    egressEnabled: true,
    isApproved: () => Promise.resolve(false),
    isWorkspaceApproved: () => Promise.resolve(true),
    trace: (trace) => traces.push(trace),
    sleep: () => Promise.resolve(),
    ...extra,
  });
  return { executor, traces, usage };
};
const task = (extra: Partial<InferenceTaskInput> = {}): InferenceTaskInput => ({
  kind: 'inference',
  id: 't1',
  type: 'classification',
  messages: [{ role: 'user', content: 'private words' }],
  budget: { timeoutMs: 5000, maxTokens: 1000 },
  ...extra,
});
const agentTask = {
  kind: 'agent',
  id: 'a1',
  type: 'software_engineering',
  dataClass: 'approved-code',
  instruction: 'fix it',
  workspace: '/w',
  budget: { timeoutMs: 5000, maxTokens: 100_000 },
} as const;
const live = () => ({ signal: new AbortController().signal });
const contract = { schema: z.strictObject({ label: z.enum(['a', 'b']) }) };
const small = mockDescriptor('small', 'local', { rank: 0 });
const large = mockDescriptor('large', 'local', { rank: 1 });
const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  assert.ok(result.ok);
  return result.value;
};

await test('invalid structured output escalates to the next local runtime', async () => {
  const first = mockInferenceRuntime(small, [textOutput('Sure! {"label":"a"}')]);
  const second = mockInferenceRuntime(large, [textOutput('{"label":"b"}')]);
  const { executor, traces } = setup([first.runtime, second.runtime]);
  const result = unwrap(await executor.generateObject(task(), contract, live()));
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.status === 'completed' && result.value, { label: 'b' });
  assert.equal(first.calls.length, 1);
  assert.equal(first.calls[0]?.options.jsonSchema?.type, 'object');
  assert.deepEqual(
    traces[0]?.attempts.map(({ outcome }) => outcome),
    ['schema_failed', 'accepted'],
  );
  assert.doesNotMatch(JSON.stringify(traces), /private words|Sure/);
});

await test('a failed quality check on private data ends as blocked, never in the cloud', async () => {
  const local = mockInferenceRuntime(small, [textOutput('{"label":"a"}')]);
  const agent = mockAgentRuntime(mockDescriptor('claude', 'agent'));
  const api = mockInferenceRuntime(mockDescriptor('api', 'external'));
  const { executor } = setup([local.runtime, agent.runtime, api.runtime]);
  const result = unwrap(
    await executor.generateObject(task(), { ...contract, accept: () => false }, live()),
  );
  assert.equal(result.status, 'blocked');
  assert.equal(result.status === 'blocked' && result.reason, 'insufficient');
  assert.equal(agent.calls.length + api.calls.length, 0);
});

await test('transient failures are retried a bounded number of times', async () => {
  const failing = [err(runtimeError('TRANSIENT', 'down'))];
  const first = mockInferenceRuntime(small, failing);
  const second = mockInferenceRuntime(large, failing);
  const { executor } = setup([first.runtime, second.runtime]);
  const result = unwrap(await executor.generateText(task(), live()));
  assert.equal(result.status, 'failed');
  assert.deepEqual([first.calls.length, second.calls.length], [2, 1]);
});

const hang = () => new Promise<never>(() => undefined);

await test('the deadline ends a runtime that ignores its signal', async () => {
  const { executor } = setup([mockInferenceRuntime(small, [hang]).runtime]);
  const input = task({ budget: { timeoutMs: 100, maxTokens: 1000 } });
  const result = unwrap(await executor.generateText(input, live()));
  assert.equal(result.status === 'failed' && result.error.code, 'TIMEOUT');
});

await test('cancelling reaches the running attempt and stops escalation', async () => {
  const controller = new AbortController();
  let seen: AbortSignal | undefined;
  const first = mockInferenceRuntime(small, [
    (options: InferenceRunOptions) => {
      seen = options.signal;
      controller.abort();
      return hang();
    },
  ]);
  const second = mockInferenceRuntime(large);
  const { executor } = setup([first.runtime, second.runtime]);
  const result = unwrap(await executor.generateText(task(), { signal: controller.signal }));
  assert.equal(result.status, 'cancelled');
  assert.equal(seen?.aborted, true);
  assert.equal(second.calls.length, 0);
});

await test('usage is recorded and a daily limit then stops the runtime', async () => {
  const capped = mockDescriptor('small', 'local', {
    limits: { concurrency: 1, requestsPerDay: 1 },
  });
  const { executor, usage } = setup([mockInferenceRuntime(capped).runtime]);
  assert.equal(unwrap(await executor.generateText(task(), live())).status, 'completed');
  assert.deepEqual(usage.today('small', new Date()), { requests: 1, tokens: 15 });
  const limited = unwrap(await executor.generateText(task(), live()));
  assert.equal(limited.status === 'blocked' && limited.reason, 'local_unavailable');
  const open = unwrap(await executor.generateText(task({ dataClass: 'public' }), live()));
  assert.equal(open.status, 'unavailable');
});

await test('parallel tasks cannot exceed a daily limit together', async () => {
  const capped = mockDescriptor('small', 'local', {
    limits: { concurrency: 5, requestsPerDay: 1 },
  });
  const { runtime, calls } = mockInferenceRuntime(capped);
  const { executor } = setup([runtime]);
  const results = await Promise.all([1, 2, 3].map(() => executor.generateText(task(), live())));
  assert.equal(calls.length, 1);
  assert.equal(results.filter((r) => unwrap(r).status === 'completed').length, 1);
});

await test('tokens spent by a failed attempt count against the budget of the next', async () => {
  const first = mockInferenceRuntime(small, [textOutput('nope', { tokensOut: 990 })]);
  const second = mockInferenceRuntime(large, [textOutput('{"label":"a"}')]);
  const { executor } = setup([first.runtime, second.runtime]);
  const result = unwrap(await executor.generateObject(task(), contract, live()));
  assert.equal(result.status, 'blocked');
  assert.equal(second.calls.length, 0);
});

await test('a failed agent run is neither repeated nor handed to another agent', async () => {
  const first = mockAgentRuntime(mockDescriptor('claude', 'agent'), [
    err(runtimeError('TRANSIENT', 'lost connection')),
  ]);
  const second = mockAgentRuntime(mockDescriptor('codex', 'agent', { rank: 1 }));
  const { executor } = setup([first.runtime, second.runtime]);
  const result = unwrap(await executor.runAgent(agentTask, live()));
  assert.equal(result.status, 'failed');
  assert.deepEqual([first.calls.length, second.calls.length], [1, 0]);
});

await test('an approval covers one exact task on one runtime', async () => {
  const agent = mockAgentRuntime(mockDescriptor('claude', 'agent'));
  const granted = new Set<string>();
  const { executor } = setup([agent.runtime], {
    isApproved: ({ taskDigest, runtimeId }) =>
      Promise.resolve(granted.has(`${taskDigest} ${runtimeId}`)),
  });
  const write = { ...agentTask, mode: 'workspace-write' } as const;
  const asked = unwrap(await executor.runAgent(write, live()));
  assert.ok(asked.status === 'approval_required');
  assert.equal(agent.calls.length, 0);
  granted.add(`${asked.taskDigest} claude`);
  const changed = { ...write, instruction: 'delete it' };
  assert.equal(unwrap(await executor.runAgent(changed, live())).status, 'approval_required');
  assert.equal(unwrap(await executor.runAgent(write, live())).status, 'completed');
});

await test('an unapproved workspace is blocked', async () => {
  const agent = mockAgentRuntime(mockDescriptor('claude', 'agent'));
  const { executor } = setup([agent.runtime], {
    isWorkspaceApproved: () => Promise.resolve(false),
  });
  assert.equal(unwrap(await executor.runAgent(agentTask, live())).status, 'blocked');
  assert.equal(agent.calls.length, 0);
});

await test('an image makes vision a required capability', async () => {
  const { executor, traces } = setup([mockInferenceRuntime(small).runtime]);
  const messages = [{ role: 'user' as const, content: 'x', images: ['aGk='] }];
  assert.equal(unwrap(await executor.generateText(task({ messages }), live())).status, 'blocked');
  assert.deepEqual(traces[0]?.rejected[0]?.reasons, ['CAPABILITY_MISSING']);
});
