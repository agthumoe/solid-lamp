import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

import { parseAgent, renderAdapters } from './adapters.ts';
import { governanceProblems } from './governance.ts';
import { readSkillLock } from './lock.ts';

const root = resolve(import.meta.dirname, '../..');
const lock = readSkillLock(root);
const source = (name: string) =>
  `---\nname: ${name}\ndescription: Does one clearly described job.\n---\n\nRead .agents/skills/review/SKILL.md.\n`;

const withCopy = (run: (copy: string) => void) => {
  const copy = mkdtempSync(join(tmpdir(), 'aetherion-governance-'));
  try {
    for (const path of ['.agents', '.claude/agents', '.claude/skills', '.codex/agents'])
      cpSync(join(root, path), join(copy, path), { recursive: true, verbatimSymlinks: true });
    for (const path of ['.gemini/agents', '.husky/pre-commit', '.husky/pre-push'])
      cpSync(join(root, path), join(copy, path), { recursive: true });
    for (const path of ['package.json', 'Makefile', 'CLAUDE.md', 'GEMINI.md'])
      cpSync(join(root, path), join(copy, path));
    run(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
};

void test('read-only roles get no edit tools; writing roles inherit', () => {
  const reviewer = renderAdapters(parseAgent('reviewer.md', source('reviewer')));
  assert.match(reviewer['.claude/agents/reviewer.md'] ?? '', /^tools: Read, Glob, Grep$/m);
  assert.match(reviewer['.gemini/agents/reviewer.md'] ?? '', /^ {2}- read_file$/m);
  assert.match(reviewer['.codex/agents/reviewer.toml'] ?? '', /do not create, edit or delete/);
  const writer = renderAdapters(parseAgent('implementer.md', source('implementer')));
  assert.doesNotMatch(writer['.claude/agents/implementer.md'] ?? '', /^tools:/m);
});

void test('an agent whose name differs from its file is rejected', () => {
  assert.throws(() => parseAgent('other.md', source('reviewer')), /match the file name/);
});

void test('the repository has no governance drift', () => {
  withCopy((copy) => assert.deepEqual(governanceProblems(copy, lock), []));
});

void test('each kind of drift is reported', () => {
  const cases: [string, (copy: string) => void, RegExp][] = [
    ['edited adapter', (c) => writeFileSync(join(c, '.codex/agents/reviewer.toml'), 'x'), /out of/],
    ['stray adapter', (c) => writeFileSync(join(c, '.claude/agents/x.md'), 'x'), /no canonical/],
    [
      'unlocked skill',
      (c) => writeFileSync(join(c, '.agents/skills/x'), 'x'),
      /not in skills-lock/,
    ],
    ['missing link', (c) => rmSync(join(c, '.claude/skills/review')), /missing link/],
    ['copied rules', (c) => writeFileSync(join(c, 'GEMINI.md'), '# Rules'), /must import/],
    ['missing hook', (c) => rmSync(join(c, '.husky/pre-push')), /missing quality gate/],
    [
      'bypass',
      (c) =>
        writeFileSync(join(c, 'Makefile'), `${readFileSync(join(c, 'Makefile'), 'utf8')}HUSKY=0`),
      /bypasses/,
    ],
  ];
  for (const [name, change, expected] of cases)
    withCopy((copy) => {
      change(copy);
      const problems = governanceProblems(copy, lock);
      assert.equal(problems.length, 1, `${name}: ${problems.join('; ')}`);
      assert.match(problems[0] ?? '', expected);
    });
});

void test('generated tool lists and preload references match each role', () => {
  for (const [name, skill] of Object.entries({
    architect: 'architecture',
    implementer: 'implementation, testing, no-comments',
    reviewer: 'review',
    'comment-reviewer': 'no-comments',
    'security-reviewer': 'security',
    verifier: 'verification',
  })) {
    const claude = readFileSync(join(root, '.claude/agents', name + '.md'), 'utf8');
    assert.ok(claude.includes('skills: [' + skill + ']'), name);
    if (name === 'implementer') assert.doesNotMatch(claude, /^tools:/m);
    else {
      const shell = name === 'verifier';
      assert.ok(claude.includes('tools: Read, Glob, Grep' + (shell ? ', Bash' : '') + '\n'));
      const gemini = readFileSync(join(root, '.gemini/agents', name + '.md'), 'utf8');
      assert.equal(gemini.includes('run_shell_command'), shell);
      assert.doesNotMatch(gemini, /write_file|replace_file/);
    }
    for (const required of skill.split(', ')) {
      assert.ok(lock.firstParty.includes(required));
      for (const path of ['.codex/agents/' + name + '.toml', '.gemini/agents/' + name + '.md']) {
        assert.ok(
          readFileSync(join(root, path), 'utf8').includes(
            '.agents/skills/' + required + '/SKILL.md',
          ),
        );
      }
    }
  }
});

void test('a missing skill reference fails and new roles default to read only', () => {
  assert.throws(
    () => parseAgent('new.md', source('new').replace('.agents/skills/review/SKILL.md', '')),
    /missing project skill/,
  );
  const files = renderAdapters(parseAgent('new.md', source('new')));
  assert.match(files['.claude/agents/new.md'] ?? '', /^tools: Read, Glob, Grep$/m);
  assert.match(files['.codex/agents/new.toml'] ?? '', /do not create, edit or delete/);
});

void test('a broken secondary skill blocks adapter generation', () => {
  withCopy((copy) => {
    const file = join(copy, '.agents/agents/implementer.md');
    writeFileSync(file, readFileSync(file, 'utf8') + 'Read .agents/skills/unknown/SKILL.md.');
    assert.throws(() => governanceProblems(copy, lock), /unknown project skill unknown/);
  });
});

void test('unlinked and malformed secondary preloads fail before generation', () => {
  for (const ref of [
    'tdd/SKILL.md',
    'testing/SKILL.mdx',
    'testing/SKILL.md.old',
    '../testing/SKILL.md',
  ]) {
    withCopy((copy) => {
      const file = join(copy, '.agents/agents/implementer.md');
      writeFileSync(file, readFileSync(file, 'utf8') + 'Read .agents/skills/' + ref + '.');
      assert.throws(() => governanceProblems(copy, lock), /skill/i);
    });
  }
});

void test('redirected adapter targets fail before synchronization', () => {
  withCopy((copy) => {
    const target = join(copy, '.claude/agents/reviewer.md');
    rmSync(target);
    symlinkSync(join(copy, 'Makefile'), target);
    assert.throws(() => governanceProblems(copy, lock), /unsafe/i);
  });
});

void test('skill lock paths cannot escape the project', () => {
  withCopy((copy) => {
    for (const bad of [
      { ...lock, firstParty: ['../../target'] },
      { ...lock, skills: [{ ...lock.skills[0], directory: '.agents/skills/../target' }] },
    ]) {
      const dir = join(copy, 'docs/development');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'skills-lock.json'), JSON.stringify(bad));
      assert.throws(() => readSkillLock(copy), /Invalid/);
    }
  });
});

void test('refuses regular skill files and redirected output directories', () => {
  for (const path of ['.claude/skills/testing', '.gemini/agents']) {
    withCopy((copy) => {
      const dest = join(copy, path);
      rmSync(dest, { recursive: true });
      if (path.endsWith('testing')) writeFileSync(dest, 'owned');
      else symlinkSync(join(copy, '.claude/agents'), dest);
      assert.throws(() => governanceProblems(copy, lock), /unsafe/i);
    });
  }
});

void test('canonical skill sources cannot redirect preloads', () => {
  withCopy((copy) => {
    const file = join(copy, '.agents/skills/testing/SKILL.md');
    const original = file + '.copy';
    cpSync(file, original);
    rmSync(file);
    symlinkSync(original, file);
    assert.throws(() => governanceProblems(copy, lock), /unsafe/i);
  });
});
