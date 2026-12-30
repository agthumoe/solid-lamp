// Writes the runtime adapters: `pnpm agents:sync`. `pnpm docs:check` reports drift.
import {
  mkdirSync,
  lstatSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { expectedAdapters, linkedSkills, strayAdapters } from './governance.ts';
import { readSkillLock } from './lock.ts';

const root = resolve(import.meta.dirname, '../..');
const lock = readSkillLock(root);
const adapters = expectedAdapters(root, lock);
for (const [path, content] of Object.entries(adapters)) {
  const file = join(root, path);
  if (existsSync(file) && readFileSync(file, 'utf8') === content) continue;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
const links = linkedSkills(lock);
mkdirSync(join(root, '.claude/skills'), { recursive: true });
for (const name of links) {
  const link = join(root, '.claude/skills', name);
  const target = `../../.agents/skills/${name}`;
  if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
    if (readlinkSync(link) === target) continue;
    rmSync(link);
  }
  symlinkSync(target, link);
}
console.log(
  `Synchronized ${Object.keys(adapters).length} agent adapters and ${links.length} skill links.`,
);
const stray = strayAdapters(root, adapters);
if (stray.length > 0) {
  console.error(`No canonical agent, remove by hand:\n${stray.join('\n')}`);
  process.exitCode = 1;
}
