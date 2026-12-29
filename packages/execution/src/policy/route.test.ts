import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { z } from 'zod';

import { agentTaskSchema } from '../contracts/agent-task.ts';
import { DATA_CLASSES, TASK_TYPES } from '../contracts/common.ts';
import { inferenceTaskSchema } from '../contracts/inference-task.ts';
import { mockDescriptor } from '../testing/mock-runtimes.ts';
import { route, type PolicyContext, type RuntimeState } from './route.ts';

const state = (
  descriptor: RuntimeState['descriptor'],
  extra: Partial<RuntimeState> = {},
): RuntimeState => ({
  descriptor,
  health: 'ready',
  inFlight: 0,
  requestsToday: 0,
  tokensToday: 0,
  ...extra,
});

const caseSchema = z.strictObject({
  name: z.string(),
  task: z.record(z.string(), z.unknown()),
  egress: z.boolean().default(true),
  approved: z.array(z.string()).default([]),
  // Per-runtime changes to the default fixture set.
  runtimes: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
  expect: z.strictObject({
    status: z.enum(['selected', 'approval_required', 'blocked', 'unavailable']),
    first: z.string().optional(),
    never: z.array(z.string()).default([]),
    reasons: z.record(z.string(), z.array(z.string())).default({}),
  }),
});
const suite = z
  .strictObject({ cases: z.array(caseSchema).min(1) })
  .parse(
    JSON.parse(
      readFileSync(
        new URL('../../../../evals/execution/routing-cases.json', import.meta.url),
        'utf8',
      ),
    ),
  );

const fixture = {
  rules: mockDescriptor('rules', 'deterministic', { taskTypes: ['categorization'] }),
  'local-small': mockDescriptor('local-small', 'local', { rank: 0 }),
  'local-large': mockDescriptor('local-large', 'local', {
    rank: 10,
    capabilities: ['text', 'json', 'tools', 'reasoning'],
  }),
  claude: mockDescriptor('claude', 'agent', { rank: 0 }),
  codex: mockDescriptor('codex', 'agent', { rank: 1 }),
  api: mockDescriptor('api', 'external', { dataClasses: ['public', 'internal'] }),
};

const budget = { timeoutMs: 1000, maxTokens: 1000 };
const parseTask = (task: Record<string, unknown>) => {
  const common = { id: 't', budget, ...task };
  return task.kind === 'agent'
    ? agentTaskSchema.parse({ instruction: 'fix', workspace: '/w', ...common })
    : inferenceTaskSchema.parse({
        kind: 'inference',
        messages: [{ role: 'user', content: 'x' }],
        ...common,
      });
};

for (const entry of suite.cases)
  await test(`routing case: ${entry.name}`, () => {
    const runtimes = Object.entries(fixture).map(([id, descriptor]) => {
      const { descriptor: changes, ...rest } = entry.runtimes[id] ?? {};
      return state({ ...descriptor, ...(changes as object | undefined) }, rest);
    });
    const decision = route(parseTask(entry.task), {
      runtimes,
      egressEnabled: entry.egress,
      workspaceApproved: true,
      approved: new Set(entry.approved),
      estimatedTokens: 10,
    });
    assert.equal(decision.status, entry.expect.status);
    const ids =
      decision.status === 'selected' ? decision.candidates.map(({ runtimeId }) => runtimeId) : [];
    if (entry.expect.first) assert.equal(ids[0], entry.expect.first);
    for (const id of entry.expect.never) assert.ok(!ids.includes(id), id);
    for (const [id, reasons] of Object.entries(entry.expect.reasons)) {
      const actual = decision.rejected.find(({ runtimeId }) => runtimeId === id)?.reasons ?? [];
      for (const reason of reasons)
        assert.ok((actual as string[]).includes(reason), `${id}: ${reason}`);
    }
  });

await test('no combination of health, budget, config or approval sends private data off the machine', () => {
  const offMachine = new Set(['claude', 'codex', 'api']);
  let checked = 0;
  for (const type of TASK_TYPES)
    for (const kind of ['inference', 'agent'])
      for (const externalRuntimeId of [undefined, 'api'])
        for (const localHealth of ['ready', 'saturated', 'down'] as const)
          for (const estimatedTokens of [1, 5000])
            for (const complexity of ['low', 'high']) {
              const context: PolicyContext = {
                runtimes: Object.values(fixture).map((descriptor) =>
                  state(
                    // Even a config that wrongly allows every class must not matter.
                    { ...descriptor, dataClasses: DATA_CLASSES },
                    descriptor.kind === 'local' ? { health: localHealth } : {},
                  ),
                ),
                egressEnabled: true,
                workspaceApproved: true,
                approved: offMachine,
                estimatedTokens,
              };
              const external =
                kind === 'inference' && externalRuntimeId ? { externalRuntimeId } : {};
              const task = parseTask({ kind, type, complexity, ...external });
              assert.equal(task.dataClass, 'private'); // unlabelled means private
              const decision = route(task, context);
              assert.notEqual(decision.status, 'approval_required');
              if (decision.status === 'selected')
                for (const { runtimeId } of decision.candidates)
                  assert.ok(!offMachine.has(runtimeId));
              checked++;
            }
  assert.equal(checked, 480);
});

await test('an external API is a candidate only when named, and then it is the only one', () => {
  const context: PolicyContext = {
    runtimes: Object.values(fixture).map((descriptor) =>
      state(descriptor, descriptor.kind === 'local' ? { health: 'down' } : {}),
    ),
    egressEnabled: true,
    workspaceApproved: false,
    approved: new Set(),
    estimatedTokens: 1,
  };
  const task = { type: 'synthesis', dataClass: 'public' };
  assert.equal(route(parseTask(task), context).status, 'unavailable');
  const named = route(parseTask({ ...task, externalRuntimeId: 'api' }), context);
  assert.deepEqual(
    named.status === 'selected' && named.candidates.map(({ runtimeId }) => runtimeId),
    ['api'],
  );
});

await test('agent and inference contracts refuse each other’s fields', () => {
  assert.throws(() => parseTask({ type: 'synthesis', workspace: '/w' }));
  assert.throws(() => parseTask({ kind: 'agent', type: 'synthesis', messages: [] }));
});
