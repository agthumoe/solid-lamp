import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type AddressInfo } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { expandScript, pushProblems, skippedTests } from './plan.ts';
import { redisAnswers } from './probe.ts';
import { runStep, runSteps, stepEnv } from './run-steps.ts';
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

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

void test('a stuck step is cancelled with everything it started, and says so', async () => {
  // Both processes ignore the polite signal, like a test runner that is wedged.
  const command = "trap '' TERM; sleep 30 & echo child=$!; wait; sleep 30";

  const result = await runStep({ name: 'stuck', command, timeoutMs: 300 });

  assert.equal(result.ok, false);
  assert.ok(result.ms < 10_000, `took ${result.ms} ms`);
  assert.match(result.output, /STUCK: cancelled after 0\.3s/);
  const child = Number(/child=(\d+)/.exec(result.output)?.[1]);
  assert.ok(child > 0);
  for (let tries = 0; tries < 20 && alive(child); tries += 1) await delay(50);
  assert.equal(alive(child), false);
});

void test('a stuck step does not hold up the others', async () => {
  const results = await runSteps(
    [
      { name: 'stuck', command: 'sleep 30', timeoutMs: 200 },
      { name: 'good', command: 'exit 0' },
    ],
    1,
    () => undefined,
  );

  assert.deepEqual(
    results.map(({ name, ok }) => [name, ok]),
    [
      ['stuck', false],
      ['good', true],
    ],
  );
});

void test('every node --test script has a time limit per test', () => {
  for (const [name, body] of Object.entries(readScripts()))
    for (const command of body.split(' && '))
      if (/^node .*--test\b/.test(command)) assert.match(command, /--test-timeout=\d+/, name);
});

void test('the container probe needs an answer, not just an open port', async () => {
  const replies = ['+PONG\r\n', ''];
  const results: boolean[] = [];
  for (const reply of replies) {
    const server = createServer((socket) => {
      socket.on('error', () => undefined);
      if (reply !== '') socket.end(reply);
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address() as AddressInfo;
    results.push(await redisAnswers(`127.0.0.1:${port}`, 300));
    server.close();
  }

  assert.deepEqual(results, [true, false]);
});
