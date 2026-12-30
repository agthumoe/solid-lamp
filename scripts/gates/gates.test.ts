import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { expandScript, pushProblems, skippedTests } from './plan.ts';
import { runSteps, stepEnv } from './run-steps.ts';
import { readScripts } from './scripts.ts';

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const ZERO = '0'.repeat(40);
const clean = { head: HEAD, dirty: false };
const line = (sha: string, remote = 'refs/heads/chore/1-x') =>
  `refs/heads/x ${sha} ${remote} ${ZERO}\n`;

void test('the gate runs every command that pnpm check runs', () => {
  const scripts = readScripts();
  const steps = expandScript(scripts, 'check');
  for (const name of ['lint', 'typecheck', 'docs:check', 'compliance:check', 'format:check'])
    assert.ok(steps.includes(scripts[name] ?? ''), name);
  for (const name of Object.keys(scripts).filter((key) => /^test:(?!int|bench)/.test(key)))
    assert.ok(steps.includes(scripts[name] ?? ''), name);
  assert.ok(steps.every((step) => !/^pnpm /.test(step)));
});

void test('expansion rejects unknown and recursive scripts', () => {
  assert.throws(() => expandScript({}, 'check'), /Unknown/);
  assert.throws(() => expandScript({ a: 'pnpm b', b: 'pnpm a' }, 'a'), /Recursive/);
});

void test('a clean push of HEAD runs the gate', () => {
  assert.deepEqual(pushProblems(line(HEAD), clean), { run: true, problems: [] });
});

void test('a push the gate cannot vouch for is refused', () => {
  assert.equal(pushProblems(line(OTHER), clean).problems.length, 1);
  assert.equal(pushProblems(line(HEAD), { ...clean, dirty: true }).problems.length, 1);
  assert.equal(pushProblems(line(HEAD, 'refs/heads/main'), clean).problems.length, 1);
  assert.equal(pushProblems(line(ZERO, 'refs/heads/main'), clean).problems.length, 1);
});

void test('deleting a task branch needs no gate', () => {
  assert.deepEqual(pushProblems(line(ZERO), clean), { run: false, problems: [] });
});

void test('skipped and unreadable integration results are not zero', () => {
  assert.equal(skippedTests('ℹ pass 3\nℹ skipped 0\n'), 0);
  assert.equal(skippedTests('ℹ skipped 2\n'), 2);
  assert.ok(Number.isNaN(skippedTests('crashed')));
});

void test('one failing step is reported and the others still run', async () => {
  const seen: string[] = [];
  const results = await runSteps(
    [
      { name: 'bad', command: 'exit 3' },
      { name: 'good', command: 'exit 0' },
    ],
    2,
    ({ name }) => seen.push(name),
  );
  assert.equal(results.find(({ name }) => name === 'bad')?.ok, false);
  assert.equal(results.find(({ name }) => name === 'good')?.ok, true);
  assert.equal(seen.length, 2);
});

void test('hook-only git variables do not reach the steps', () => {
  process.env.GIT_DIR = '/nowhere';
  try {
    assert.equal(stepEnv().GIT_DIR, undefined);
  } finally {
    delete process.env.GIT_DIR;
  }
});

void test('an interrupt during container startup cleans up the pending launch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-interrupt-'));
  try {
    writeFileSync(
      join(dir, 'docker'),
      `#!/bin/sh
case "$1" in
 run)
   kill -TERM "$PPID"
   /bin/sleep 0.1
   echo fixture-id
   ;;
 rm) echo "$*" > removed ;;
 *) exit 1 ;;
esac
`,
      { mode: 0o700 },
    );
    const child = spawnSync(process.execPath, [join(import.meta.dirname, 'integration.ts')], {
      cwd: dir,
      env: { PATH: dir },
      timeout: 5000,
    });
    assert.equal(child.status, 130);
    assert.equal(
      readFileSync(join(dir, 'removed'), 'utf8').trim(),
      'rm --force --volumes fixture-id',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
