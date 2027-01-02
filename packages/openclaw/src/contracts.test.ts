import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TASK_STATES,
  TERMINAL_TASK_STATES,
  isTerminalTaskState,
  type TaskState,
} from './contracts.ts';

void test('terminal task states are a subset of task states and stop a poller', () => {
  for (const state of TERMINAL_TASK_STATES)
    assert.ok((TASK_STATES as readonly string[]).includes(state));
  assert.ok(isTerminalTaskState('completed'));
  assert.ok(isTerminalTaskState('cancelled'));
  assert.ok(isTerminalTaskState('failed'));
});

void test('non-terminal states keep a poller going', () => {
  const ongoing: readonly TaskState[] = ['submitted', 'in_progress', 'blocked'];
  for (const state of ongoing) assert.equal(isTerminalTaskState(state), false);
});
