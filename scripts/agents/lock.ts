import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  firstParty: z.array(z.string()),
  skills: z.array(
    z.object({
      name: z.string(),
      directory: z.string(),
      repository: z.string(),
      commit: z.string(),
      licenseFile: z.string().optional(),
      files: z.record(z.string(), z.string()),
    }),
  ),
});

export const readSkillLock = (root: string) =>
  schema.parse(JSON.parse(readFileSync(join(root, 'docs/development/skills-lock.json'), 'utf8')));
