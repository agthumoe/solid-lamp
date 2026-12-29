// Writes the runtime adapters: `pnpm agents:sync`. `pnpm docs:check` reports drift.
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { expectedAdapters, linkedSkills, strayAdapters } from './governance.ts';
import { readSkillLock } from './lock.ts';

const root = resolve(import.meta.dirname, '../..');
const adapters = expectedAdapters(root);
for (const [path, content] of Object.entries(adapters)) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}
const links = linkedSkills(readSkillLock(root));
mkdirSync(join(root, '.claude/skills'), { recursive: true });
for (const name of links) {
  const link = join(root, '.claude/skills', name);
  // Not recursive: a real directory here is someone's work, so fail instead of deleting it.
  rmSync(link, { force: true });
  symlinkSync(`../../.agents/skills/${name}`, link);
}
console.log(
  `Wrote ${Object.keys(adapters).length} agent adapters and ${links.length} skill links.`,
);
const stray = strayAdapters(root, adapters);
if (stray.length > 0) {
  console.error(`No canonical agent, remove by hand:\n${stray.join('\n')}`);
  process.exitCode = 1;
}
