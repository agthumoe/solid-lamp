import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { z } from 'zod';

void test('simple default bug preserves explicit zero', () => {
  const fallback = (n?: number) => n ?? 5;
  const original = (n?: number) => n || 5;
  assert.equal(original(0), 5);
  assert.equal(fallback(0), 0);
  assert.equal(fallback(), 5);
});

function collect(ids: string[], limit: number): string[] {
  const unique = new Set<string>();
  for (const id of ids) {
    if (unique.size === limit) break;
    unique.add(id);
  }
  return [...unique];
}

void test('captured solo and adaptive output passes, seeded alternative and both corrections fail', () => {
  const cases: [string[], number, string[]][] = [
    [['a', 'a', 'b'], 2, ['a', 'b']],
    [['a'], 0, []],
    [[''], 1, ['']],
    [['__proto__', 'constructor', 'toString'], 2, ['__proto__', 'constructor']],
    [[], 1, []],
  ];
  for (const [ids, limit, expected] of cases) assert.deepEqual(collect(ids, limit), expected);
  const alternatives: (typeof collect)[] = [
    (ids, limit) => [...new Set(ids.slice(0, limit))],
    (ids, limit) => [...new Set(ids)].slice(0, limit || ids.length),
    (ids, limit) => [...new Set(ids.filter(Boolean))].slice(0, limit),
  ];
  for (const [index, alternative] of alternatives.entries()) {
    const example = cases[index];
    assert.ok(example);
    assert.notDeepEqual(alternative(example[0], example[1]), example[2]);
  }
});

const schema = z.strictObject({
  owner: z.string().min(1),
  action: z.string().min(1),
  expiresAtMs: z.int(),
});
function matches(input: unknown, owner: string, action: string, now: number): boolean {
  const result = schema.safeParse(input);
  return (
    result.success &&
    Number.isSafeInteger(now) &&
    result.data.owner === owner &&
    result.data.action === action &&
    result.data.expiresAtMs > now
  );
}
void test('captured shared grant predicate rejects malformed and expired input', () => {
  const grant = { owner: 'a', action: 'send', expiresAtMs: 11 };
  const check = (input: unknown) => matches(input, 'a', 'send', 10);
  assert.equal(check(grant), true);
  for (const input of [
    null,
    {},
    { ...grant, owner: 'b' },
    { ...grant, action: 'read' },
    { ...grant, extra: true },
    ...[9, 10, '11', Number.MAX_SAFE_INTEGER + 1].map((expiresAtMs) => ({ ...grant, expiresAtMs })),
  ])
    assert.equal(check(input), false);
});

void test('two concurrent writers change only their own disposable Git worktrees', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'governance-eval-'));
  try {
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: dir,
        env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' },
        stdio: 'pipe',
      });
    git('clone', '--bare', '--no-local', resolve(import.meta.dirname, '../..'), 'copy.git');
    const names = ['left', 'right'];
    for (const name of names)
      git('--git-dir=copy.git', 'worktree', 'add', '--no-checkout', '-b', name, name, 'HEAD');
    const writes = await Promise.allSettled(
      names.map((name) => writeFile(join(dir, name, 'sample.ts'), name, { flag: 'wx' })),
    );
    for (const result of writes) assert.equal(result.status, 'fulfilled');
    for (const name of names)
      assert.equal(readFileSync(join(dir, name, 'sample.ts'), 'utf8'), name);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

void test('both timed outputs preserve line breaks and non-ASCII spaces', () => {
  const normalize = (s: string) => s.replace(/^[ \t]+|[ \t]+$/g, '');
  for (const s of ['', 'a b', 'a\t b', '\u00a0', 'x \n', 'x \r\n', 'x \u2028', 'x \u2029']) {
    assert.equal(normalize(' \t' + s + '\t '), s);
  }
});
