import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';

import { parseAgent, renderAdapters } from './adapters.ts';

const AGENTS = '.agents/agents';
const SKILLS = '.agents/skills';
const ADAPTER_DIRECTORIES = ['.claude/agents', '.codex/agents', '.gemini/agents'];
const skillMeta = z.object({ name: z.string(), description: z.string().min(20).max(1024) });

const names = (path: string) => (existsSync(path) ? readdirSync(path).sort() : []);

/** Every generated adapter file, keyed by path relative to the repository root. */
export function expectedAdapters(root: string): Record<string, string> {
  const adapters: Record<string, string> = {};
  for (const file of names(join(root, AGENTS))) {
    const agent = parseAgent(file, readFileSync(join(root, AGENTS, file), 'utf8'));
    for (const skill of agent.skills)
      if (!existsSync(join(root, SKILLS, skill, 'SKILL.md')))
        throw new Error(file + ': unknown project skill ' + skill);
    Object.assign(adapters, renderAdapters(agent));
  }
  return adapters;
}

/** Files in the adapter directories that no canonical agent generates. */
export function strayAdapters(root: string, expected: Readonly<Record<string, string>>): string[] {
  return ADAPTER_DIRECTORIES.flatMap((directory) =>
    names(join(root, directory)).map((file) => `${directory}/${file}`),
  ).filter((path) => expected[path] === undefined);
}

export type SkillLock = Readonly<{
  firstParty: readonly string[];
  skills: readonly Readonly<{ directory: string; repository: string }>[];
}>;

/**
 * Claude Code reads only `.claude/skills`, so each skill is linked there. The pstack subset is
 * not: Claude Code gets the complete pstack from its official plugin.
 */
export const linkedSkills = (lock: SkillLock): string[] =>
  [
    ...lock.firstParty,
    ...lock.skills
      .filter(({ repository }) => repository !== 'cursor/plugins')
      .map(({ directory }) => directory.slice(`${SKILLS}/`.length)),
  ].sort();

export function governanceProblems(root: string, lock: SkillLock): string[] {
  const problems: string[] = [];
  const expected = expectedAdapters(root);
  for (const [path, content] of Object.entries(expected))
    if (!existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== content)
      problems.push(`${path}: out of date, run pnpm agents:sync`);
  for (const path of strayAdapters(root, expected))
    problems.push(`${path}: no canonical agent in ${AGENTS}`);

  const vendored = lock.skills.map(({ directory }) => directory.slice(`${SKILLS}/`.length));
  const known = [...lock.firstParty, ...vendored].sort();
  const present = names(join(root, SKILLS));
  for (const name of present.filter((entry) => !known.includes(entry)))
    problems.push(`${SKILLS}/${name}: not in skills-lock.json`);
  for (const name of lock.firstParty) {
    const file = join(root, SKILLS, name, 'SKILL.md');
    const match = existsSync(file) && /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(file, 'utf8'));
    const meta = skillMeta.safeParse(match ? parse(match[1] ?? '') : undefined);
    if (!meta.success || meta.data.name !== name)
      problems.push(`${SKILLS}/${name}: missing or invalid SKILL.md frontmatter`);
  }
  const linked = linkedSkills(lock);
  for (const name of linked) {
    const link = join(root, '.claude/skills', name);
    const stat = lstatSync(link, { throwIfNoEntry: false });
    if (!stat?.isSymbolicLink() || readlinkSync(link) !== `../../${SKILLS}/${name}`)
      problems.push(`.claude/skills/${name}: missing link, run pnpm agents:sync`);
  }
  for (const name of names(join(root, '.claude/skills')).filter((entry) => !linked.includes(entry)))
    problems.push(`.claude/skills/${name}: not a linked project skill`);

  for (const file of ['CLAUDE.md', 'GEMINI.md'])
    if (
      !existsSync(join(root, file)) ||
      !/^@(?:\.\/)?AGENTS\.md$/m.test(readFileSync(join(root, file), 'utf8'))
    )
      problems.push(`${file}: must import AGENTS.md`);
  for (const hook of ['.husky/pre-commit', '.husky/pre-push'])
    if (!existsSync(join(root, hook))) problems.push(`${hook}: missing quality gate`);
  for (const file of [
    'package.json',
    'Makefile',
    ...names(join(root, '.husky'))
      .filter((name) => name !== '_')
      .map((name) => `.husky/${name}`),
  ])
    if (/--no-verify|HUSKY=0/.test(readFileSync(join(root, file), 'utf8')))
      problems.push(`${file}: bypasses the quality gates`);
  return problems;
}
