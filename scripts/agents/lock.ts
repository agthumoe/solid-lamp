import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  firstParty: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)),
  skills: z.array(
    z.object({
      name: z.string(),
      directory: z.string().regex(/^\.agents\/skills\/[a-z][a-z0-9-]*$/),
      repository: z.string(),
      commit: z.string(),
      licenseFile: z.string().optional(),
      files: z.record(z.string(), z.string()),
    }),
  ),
});

export const readSkillLock = (root: string) =>
  schema.parse(JSON.parse(readFileSync(join(root, 'docs/development/skills-lock.json'), 'utf8')));
