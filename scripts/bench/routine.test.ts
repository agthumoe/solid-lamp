import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { routineSuiteSchema, scoreRoutine, verdicts } from './routine-scoring.ts';

const { suites } = routineSuiteSchema.parse(
  JSON.parse(
    readFileSync(new URL('../../evals/execution/routine-tasks.json', import.meta.url), 'utf8'),
  ),
);

await test('every routine case can be solved, and a wrong answer fails it', () => {
  const ids = new Set<string>();
  for (const { cases } of suites)
    for (const entry of cases) {
      assert.ok(!ids.has(entry.id), entry.id);
      ids.add(entry.id);
      const right = 'expected' in entry ? entry.expected : { text: entry.reference };
      assert.equal(scoreRoutine(entry, JSON.stringify(right)), true, entry.id);
      const wrong = 'expected' in entry ? { ...entry.expected, extra: 1 } : { text: 'No idea.' };
      assert.equal(scoreRoutine(entry, JSON.stringify(wrong)), false, entry.id);
      assert.equal(scoreRoutine(entry, `Sure: ${JSON.stringify(right)}`), false, entry.id);
    }
  assert.equal(ids.size, 35);
});

await test('text facts match whole values only', () => {
  const entry = {
    id: 'x-1',
    input: 'x',
    include: ['3'],
    exclude: [],
    maxChars: 50,
    reference: '3',
  };
  for (const [text, expected] of [
    ['3 left.', true],
    ['There are 3.', true],
    ['13 left', false],
    ['2.3 left', false],
    ['3.5 left', false],
  ] as const)
    assert.equal(scoreRoutine(entry, JSON.stringify({ text })), expected, text);
});

await test('a candidate must reach the threshold and match the baseline', () => {
  const result = (passed: number) => [{ type: 'extraction', passed, total: 5 }];
  assert.equal(verdicts(result(4))[0]?.verdict, 'passed');
  assert.equal(verdicts(result(3))[0]?.verdict, 'failed');
  assert.equal(verdicts(result(4), result(5))[0]?.verdict, 'failed');
  assert.equal(verdicts(result(5), result(5))[0]?.verdict, 'passed');
});
