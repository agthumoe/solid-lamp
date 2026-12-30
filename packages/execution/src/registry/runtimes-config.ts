import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import { appError, err, ok, type AppError, type Result } from '@aetherion/shared';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

import { CAPABILITIES, runtimeIdSchema, TASK_TYPES } from '../contracts/common.ts';

const absolutePath = z.string().refine(isAbsolute, 'must be an absolute path');

const limitsSchema = z.strictObject({
  concurrency: z.int().min(1).max(32),
  requests_per_day: z.int().min(0).optional(),
  tokens_per_day: z.int().min(0).optional(),
});

const base = {
  id: runtimeIdSchema,
  enabled: z.boolean(),
  rank: z.int().min(0).max(100).default(0),
  task_types: z.array(z.enum(TASK_TYPES)).min(1),
  capabilities: z.array(z.enum(CAPABILITIES)).min(1),
  // Task-quality results; each must come from a recorded evaluation run.
  evidence: z.partialRecord(z.enum(TASK_TYPES), z.enum(['passed', 'failed'])).default({}),
};

// Off-machine runtimes must state both limits, so no provider can be used without a ceiling.
const cappedLimits = limitsSchema.required();

const localSchema = z.strictObject({
  ...base,
  limits: limitsSchema,
  // A role, never a model tag: models.yaml and the catalog stay the only binding.
  role: z.enum(['chat', 'router', 'coder', 'vision', 'deep']),
  think: z.boolean().default(false),
  max_queued: z.int().min(1).max(160).default(8),
});

const agentSchema = z.strictObject({
  ...base,
  limits: cappedLimits,
  cli: z.enum(['claude-code', 'codex', 'gemini']),
  home: absolutePath.optional(),
  data_classes: z.array(z.enum(['public', 'approved-code', 'internal'])),
});

const externalSchema = z.strictObject({
  ...base,
  limits: cappedLimits,
  base_url: z.url({ protocol: /^https$/ }),
  model: z.string().min(1).max(128),
  // Name of the environment variable holding the key; the key itself never goes in this file.
  key_env: z.string().regex(/^AETHERION_[A-Z0-9_]+$/),
  data_classes: z.array(z.enum(['public', 'internal'])),
});

const runtimesSchema = z
  .strictObject({
    egress_enabled: z.boolean(),
    approved_workspaces: z.array(absolutePath),
    local: z.array(localSchema).min(1),
    agents: z.array(agentSchema),
    external: z.array(externalSchema),
  })
  .superRefine((config, ctx) => {
    const ids = [...config.local, ...config.agents, ...config.external].map(({ id }) => id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'duplicate runtime id' });
    config.agents.forEach((agent, index) => {
      if (agent.enabled && !agent.home)
        ctx.addIssue({
          code: 'custom',
          path: ['agents', index, 'home'],
          message: 'an enabled agent needs its own home folder',
        });
    });
  });

export type RuntimesConfig = z.infer<typeof runtimesSchema>;

export const parseRuntimesConfig = (
  text: string,
): Result<RuntimesConfig, AppError<'VALIDATION_FAILED'>> => {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch {
    return err(appError('VALIDATION_FAILED', 'runtimes.yaml is not valid YAML'));
  }
  const parsed = runtimesSchema.safeParse(raw);
  if (parsed.success) return ok(parsed.data);
  const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  return err(appError('VALIDATION_FAILED', `invalid runtimes.yaml: ${problems.join('; ')}`));
};

export const loadRuntimesConfig = async (
  path: string,
): Promise<Result<RuntimesConfig, AppError<'VALIDATION_FAILED'>>> => {
  try {
    return parseRuntimesConfig(await readFile(path, 'utf8'));
  } catch {
    return err(appError('VALIDATION_FAILED', 'runtimes.yaml could not be read'));
  }
};
