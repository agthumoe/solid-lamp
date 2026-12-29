import assert from 'node:assert/strict';
import test from 'node:test';

import { createExecutor, createMemoryLedger, createRuntimeRegistry } from '@aetherion/execution';
import {
  mockAgentRuntime,
  mockDescriptor,
  mockInferenceRuntime,
  textOutput,
} from '@aetherion/execution/testing';
import { err, ok } from '@aetherion/shared';

import type { IssueUpdate, PaperclipClient, UsageEvent } from './paperclip-client.ts';
import { runHeartbeat, type HeartbeatDeps } from './run-heartbeat.ts';
import { companySchemas } from './task-contract.ts';

const RUN = '00000000-0000-4000-8000-000000000001';
const AGENT = '00000000-0000-4000-8000-000000000002';
const ISSUE = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';

type Setup = {
  data?: unknown;
  inbox?: Awaited<ReturnType<PaperclipClient['inbox']>>;
  conflict?: boolean;
  reply?: NonNullable<Parameters<typeof mockInferenceRuntime>[1]>[number];
  dataClasses?: HeartbeatDeps['dataClasses'];
  signal?: AbortSignal;
};

const setup = (options: Setup = {}) => {
  const updates: IssueUpdate[] = [];
  const usage: UsageEvent[] = [];
  const claimed: string[] = [];
  const local = mockInferenceRuntime(mockDescriptor('local.test', 'local'), [
    options.reply ?? textOutput('Done.'),
  ]);
  const cloud = mockAgentRuntime(mockDescriptor('cloud.test', 'agent'));
  const executor = createExecutor({
    registry: createRuntimeRegistry([local.runtime, cloud.runtime]),
    usage: createMemoryLedger(),
    egressEnabled: false,
    isApproved: () => Promise.resolve(false),
    isWorkspaceApproved: () => Promise.resolve(false),
    trace: () => undefined,
    sleep: () => Promise.resolve(),
  });
  const paperclip: PaperclipClient = {
    inbox: () =>
      Promise.resolve(
        options.inbox ??
          ok([{ id: ISSUE, status: 'todo', dependencyReady: true, activeRun: { id: RUN } }]),
      ),
    checkout: (id) => {
      claimed.push(id);
      return Promise.resolve(
        options.conflict ? err({ code: 'CONFLICT', message: 'held' }) : ok(undefined),
      );
    },
    issue: (id) =>
      Promise.resolve(
        ok({
          id,
          title: 'Sort this note',
          description: 'Text',
          schemaBlocks: [
            {
              schema: 'aetherion-task',
              version: 1,
              data: options.data ?? {
                type: 'summarization',
                dataClass: 'internal',
                acceptance: ['One line'],
              },
            },
          ],
        }),
      ),
    update: (_id, update) => {
      updates.push(update);
      return Promise.resolve(ok(undefined));
    },
    reportUsage: (event) => {
      usage.push(event);
      return Promise.resolve(ok(undefined));
    },
  };
  const run = () =>
    runHeartbeat({
      paperclip,
      executor,
      runId: RUN,
      agentId: AGENT,
      instructions: 'You summarize.',
      dataClasses: options.dataClasses ?? ['public', 'approved-code', 'internal'],
      signal: options.signal ?? new AbortController().signal,
    });
  return { run, updates, usage, claimed, cloudCalls: cloud.calls };
};

await test('a valid task is completed with a structured result and zero-cost usage', async () => {
  const h = setup();
  assert.equal(await h.run(), 'completed');
  assert.equal(h.updates[0]?.status, 'done');
  assert.equal(h.updates[0]?.commentSchemaBlocks?.[0]?.schema, 'aetherion-result');
  assert.equal(h.updates[0]?.commentSchemaBlocks?.[0]?.data.answer, 'Done.');
  assert.equal(h.usage[0]?.issueId, ISSUE);
});

await test('a labelled task answers with an allowed label only', async () => {
  const data = {
    type: 'classification',
    dataClass: 'public',
    acceptance: ['Pick one'],
    labels: ['bug', 'idea'],
  };
  const good = setup({ data, reply: textOutput('{"label":"bug"}') });
  assert.equal(await good.run(), 'completed');
  assert.equal(good.updates[0]?.comment, 'bug');

  const bad = setup({ data, reply: textOutput('{"label":"other"}') });
  assert.equal(await bad.run(), 'blocked');
  assert.equal(bad.updates[0]?.status, 'blocked');
});

await test('a missing data class counts as private and is refused in the shared company', async () => {
  const h = setup({ data: { type: 'summarization', acceptance: ['One line'] } });
  assert.equal(await h.run(), 'blocked');
  assert.match(h.updates[0]?.comment ?? '', /`private` is not allowed/);
  assert.equal(h.usage.length, 0);
});

await test('private work that local models cannot do is blocked, never sent to a cloud agent', async () => {
  const h = setup({
    data: { type: 'summarization', dataClass: 'private', acceptance: ['One line'] },
    dataClasses: ['private'],
    reply: err({ code: 'TRANSIENT', message: 'busy' }),
  });
  assert.equal(await h.run(), 'blocked');
  assert.equal(h.cloudCalls.length, 0);
});

await test('a task without a valid contract is blocked with a reason', async () => {
  const h = setup({ data: { type: 'summarization', surprise: true } });
  assert.equal(await h.run(), 'blocked');
  assert.match(h.updates[0]?.comment ?? '', /aetherion-task@1/);
  // Paperclip refuses `blocked` without an owner, and agents may only name themselves.
  assert.deepEqual(h.updates[0]?.unblockDescriptor?.owner, { agentId: AGENT });
});

await test('tasks with open dependencies are left alone', async () => {
  const h = setup({ inbox: ok([{ id: ISSUE, status: 'todo', dependencyReady: false }]) });
  assert.equal(await h.run(), 'idle');
  assert.deepEqual(h.claimed, []);
});

await test('the task tied to this run comes first, and a held task is not retried', async () => {
  const inbox = ok([
    { id: OTHER, status: 'todo', dependencyReady: true },
    { id: ISSUE, status: 'blocked', dependencyReady: true, activeRun: { id: RUN } },
  ]);
  const h = setup({ inbox, conflict: true });
  assert.equal(await h.run(), 'idle');
  assert.deepEqual(h.claimed, [ISSUE]);
  assert.equal(h.updates.length, 0);
});

await test('a cancelled run changes nothing in Paperclip', async () => {
  const h = setup({ signal: AbortSignal.abort() });
  assert.equal(await h.run(), 'cancelled');
  assert.equal(h.updates.length, 0);
});

await test('an unreachable Paperclip is a failure, not an idle run', async () => {
  const h = setup({ inbox: err({ code: 'UNAVAILABLE', message: 'down' }) });
  assert.equal(await h.run(), 'paperclip_failed');
});

await test('company schemas are plain JSON Schema objects', () => {
  for (const { jsonSchema } of companySchemas()) assert.equal(jsonSchema.type, 'object');
});
