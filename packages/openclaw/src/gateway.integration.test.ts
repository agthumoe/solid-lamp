import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createFakeChannel,
  createFakeDelegation,
  createStaticLocalAnswer,
} from './testing/index.ts';
import { handleRequest, type GatewayDeps } from './gateway.ts';
import { prefixClassifier } from './classify.ts';

// End-to-end bridge loop with Telegram mocked: a real owner message flows through the real
// classifier, gateway and Paperclip delegation fake, and the Telegram channel is represented by
// the recording fake. OpenClaw owns the real Telegram transport (ADR 0012); these tests prove the
// custom bridge contract without a live bot. `newId` is fixed so correlation ids are assertable.

const OWNER = { channel: 'telegram', id: '424242' } as const;

const ownerMessage = (text: string, receivedAt = '2027-01-02T10:00:00.000Z') => ({
  channel: 'telegram',
  senderId: OWNER.id,
  text,
  receivedAt,
});

const deps = (over: Partial<GatewayDeps>): GatewayDeps => ({
  owner: OWNER,
  classify: prefixClassifier(),
  localAnswer: createStaticLocalAnswer('Here is what the brain knows.'),
  delegation: createFakeDelegation({ state: 'completed', result: 'Done — summary attached.' }),
  channel: createFakeChannel(),
  newId: () => 'corr-1',
  ...over,
});

void test('a routine Telegram message is answered locally and delivered once', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed' });
  const result = await handleRequest(ownerMessage('What did I note about the roadmap?'), {
    ...deps({}),
    channel,
    delegation,
  });

  assert.ok(result.ok);
  assert.equal(result.value.decision, 'answered');
  assert.deepEqual(
    channel.sent.map((n) => ({ kind: n.kind, channel: n.channel, to: n.recipientId })),
    [{ kind: 'answer', channel: 'telegram', to: OWNER.id }],
  );
  assert.equal(delegation.submissions.length, 0);
});

void test('a /task Telegram message is delegated and reports progress then result', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed', result: 'Shipped.' });
  const result = await handleRequest(ownerMessage('/task Draft the Q1 OKRs\nFocus on retention'), {
    ...deps({}),
    channel,
    delegation,
  });

  assert.ok(result.ok);
  assert.equal(result.value.decision, 'delegated');
  assert.equal(result.value.correlationId, 'corr-1');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'result'],
  );
  assert.equal(delegation.submissions.length, 1);
  const [task] = delegation.submissions;
  assert.equal(task?.title, 'Draft the Q1 OKRs');
  for (const n of channel.sent) assert.equal(n.correlationId, 'corr-1');
});

void test('a duplicate Telegram update does not submit the task twice', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'in_progress' });
  const msg = ownerMessage('/task Reconcile the October ledger');
  const shared = { ...deps({}), channel, delegation };

  const first = await handleRequest(msg, shared);
  const second = await handleRequest(msg, shared);

  assert.ok(first.ok);
  assert.ok(second.ok);
  assert.equal(delegation.submissions.length, 1);
});

void test('a blocked task awaiting approval is delivered as an approval request', async () => {
  const channel = createFakeChannel();
  const result = await handleRequest(ownerMessage('/task Pay the hosting invoice'), {
    ...deps({}),
    channel,
    delegation: createFakeDelegation({
      state: 'blocked',
      reason: 'Approval required to send payment.',
    }),
  });

  assert.ok(result.ok);
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'approval_request'],
  );
});

void test('a non-owner Telegram sender is refused and nothing is delivered', async () => {
  const channel = createFakeChannel();
  const result = await handleRequest(
    { ...ownerMessage('/task do something'), senderId: '999' },
    { ...deps({}), channel },
  );

  assert.ok(!result.ok);
  assert.equal(result.error.code, 'FORBIDDEN');
  assert.equal(channel.sent.length, 0);
});
