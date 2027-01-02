import assert from 'node:assert/strict';
import test from 'node:test';

import { prefixClassifier } from './classify.ts';
import type { GatewayRequest } from './contracts.ts';
import { handleRequest, type GatewayDeps } from './gateway.ts';
import {
  createFakeChannel,
  createFakeDelegation,
  createStaticLocalAnswer,
  type FakeChannel,
  type FakeDelegation,
} from './testing/fakes.ts';

const OWNER = { channel: 'telegram', id: 'owner-123' } as const;

const request = (text: string, over: Partial<GatewayRequest> = {}): GatewayRequest => ({
  channel: 'telegram',
  senderId: 'owner-123',
  text,
  receivedAt: '2026-12-30T00:00:00.000Z',
  ...over,
});

const makeDeps = (
  channel: FakeChannel,
  delegation: FakeDelegation,
  over: Partial<GatewayDeps> = {},
): GatewayDeps => {
  let n = 0;
  return {
    owner: OWNER,
    classify: prefixClassifier(),
    localAnswer: createStaticLocalAnswer('Here is the answer.'),
    delegation,
    channel,
    newId: () => `id${String((n += 1))}`,
    ...over,
  };
};

void test('a routine question is answered locally and never delegated', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed', result: 'x' });
  const outcome = await handleRequest(
    request('what is on my calendar?'),
    makeDeps(channel, delegation),
  );
  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.value.decision, 'answered');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['answer'],
  );
  assert.equal(delegation.submissions.length, 0);
});

void test('an organizational task is delegated to Paperclip and the owner is notified', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed', result: 'Summary: done.' });
  const outcome = await handleRequest(
    request('/task draft the weekly review'),
    makeDeps(channel, delegation),
  );
  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.value.decision, 'delegated');
  assert.equal(outcome.ok && outcome.value.correlationId, 'id1');
  assert.equal(delegation.submissions.length, 1);
  assert.equal(delegation.submissions[0]?.title, 'draft the weekly review');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'result'],
  );
  assert.equal(channel.sent[1]?.text, 'Summary: done.');
});

void test('resubmitting the same owner message creates one task (idempotent)', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'submitted' });
  const deps = makeDeps(channel, delegation);
  const first = await handleRequest(request('/task ingest the new notes'), deps);
  const second = await handleRequest(request('/task ingest the new notes'), deps);
  assert.equal(delegation.submissions.length, 1);
  assert.equal(first.ok && first.value.correlationId, 'id1');
  assert.equal(second.ok && second.value.correlationId, 'id1');
});

void test('a message from anyone but the owner is refused and nothing is sent', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed' });
  const outcome = await handleRequest(
    request('/task do something', { senderId: 'intruder-999' }),
    makeDeps(channel, delegation),
  );
  assert.equal(outcome.ok, false);
  assert.equal(!outcome.ok && outcome.error.code, 'FORBIDDEN');
  assert.equal(channel.sent.length, 0);
  assert.equal(delegation.submissions.length, 0);
});

void test('delegation does not recurse past the depth limit', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed' });
  const outcome = await handleRequest(
    request('/task spawn more work'),
    makeDeps(channel, delegation),
    1,
  );
  assert.equal(outcome.ok && outcome.value.decision, 'depth_exceeded');
  assert.equal(delegation.submissions.length, 0);
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['blocked'],
  );
});

void test('a task blocked for approval becomes an approval request to the owner', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({
    state: 'blocked',
    reason: 'Needs owner approval to send email',
  });
  const outcome = await handleRequest(
    request('/task email the team'),
    makeDeps(channel, delegation),
  );
  assert.equal(outcome.ok && outcome.value.decision, 'delegated');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'approval_request'],
  );
});

void test('a malformed request is rejected at the boundary', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'completed' });
  const outcome = await handleRequest({ channel: 'telegram' }, makeDeps(channel, delegation));
  assert.equal(outcome.ok, false);
  assert.equal(!outcome.ok && outcome.error.code, 'VALIDATION_FAILED');
});

void test('a channel outage surfaces as a typed error', async () => {
  const channel = createFakeChannel(true);
  const delegation = createFakeDelegation({ state: 'completed' });
  const outcome = await handleRequest(request('hello'), makeDeps(channel, delegation));
  assert.equal(outcome.ok, false);
  assert.equal(!outcome.ok && outcome.error.code, 'UNAVAILABLE');
});

void test('a cancelled task notifies the owner and ends (terminal)', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'cancelled', reason: 'Owner cancelled it.' });
  const outcome = await handleRequest(request('/task do the thing'), makeDeps(channel, delegation));
  assert.equal(outcome.ok && outcome.value.decision, 'delegated');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'blocked'],
  );
  assert.equal(channel.sent.at(-1)?.text, 'Owner cancelled it.');
});

void test('a failed task notifies the owner and ends (terminal)', async () => {
  const channel = createFakeChannel();
  const delegation = createFakeDelegation({ state: 'failed', reason: 'The runtime errored.' });
  const outcome = await handleRequest(request('/task do the thing'), makeDeps(channel, delegation));
  assert.equal(outcome.ok && outcome.value.decision, 'delegated');
  assert.deepEqual(
    channel.sent.map((n) => n.kind),
    ['progress', 'blocked'],
  );
});
