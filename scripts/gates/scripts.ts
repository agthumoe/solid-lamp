import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import type { Scripts } from './plan.ts';
import { ROOT } from './run-steps.ts';

const manifest = z.object({ scripts: z.record(z.string(), z.string()) });

export const readScripts = (): Scripts =>
  manifest.parse(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))).scripts;
