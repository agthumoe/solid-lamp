import { readFile } from 'node:fs/promises';

import {
  appError,
  createSecretCheck,
  err,
  ok,
  type AppError,
  type Result,
} from '@aetherion/shared';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

const clientSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  key_env: z.string().regex(/^AETHERION_CLIENT_KEY_[A-Z0-9_]+$/),
  roles: z.array(z.enum(['chat', 'router', 'coder', 'vision', 'deep'])).min(1),
  priority: z.enum(['interactive', 'background']),
  timeout_seconds: z.int().min(1).max(900),
});
const clientsSchema = z.strictObject({ clients: z.array(clientSchema).max(32) });

export type ClientRole = z.infer<typeof clientSchema>['roles'][number];
export type InferenceClientIdentity = {
  readonly id: string;
  readonly roles: readonly ClientRole[];
  readonly priority: 'interactive' | 'background';
  readonly timeoutMs: number;
};
export type ClientDirectory = {
  readonly size: number;
  readonly authenticate: (authorization: string | undefined) => InferenceClientIdentity | undefined;
};

const invalid = (message: string) => err(appError('VALIDATION_FAILED', message));

/** Every key must be long, unique and different from the internal secret; errors name keys only. */
export const parseClientDirectory = (
  text: string,
  env: Readonly<Record<string, string | undefined>>,
  internalSecret: string,
): Result<ClientDirectory, AppError<'VALIDATION_FAILED'>> => {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch {
    return invalid('inference-clients.yaml is not valid YAML');
  }
  const parsed = clientsSchema.safeParse(raw);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join('.') || '<root>');
    return invalid(`invalid inference-clients.yaml at ${paths.join(', ')}`);
  }
  const ids = new Set<string>();
  const keys = new Set([internalSecret]);
  const entries: {
    readonly matches: ReturnType<typeof createSecretCheck>;
    readonly client: InferenceClientIdentity;
  }[] = [];
  for (const { id, key_env, roles, priority, timeout_seconds } of parsed.data.clients) {
    const key = env[key_env];
    if (!key || key.length < 32) return invalid(`${key_env} must hold at least 32 characters`);
    if (keys.has(key)) return invalid(`${key_env} repeats another key`);
    if (ids.has(id)) return invalid(`duplicate inference client: ${id}`);
    keys.add(key);
    ids.add(id);
    entries.push({
      matches: createSecretCheck(key),
      client: { id, roles, priority, timeoutMs: timeout_seconds * 1000 },
    });
  }
  return ok({
    size: entries.length,
    authenticate: (authorization) => {
      const key = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1];
      return entries.find(({ matches }) => matches(key))?.client;
    },
  });
};

export const loadClientDirectory = async (
  path: string,
  env: Readonly<Record<string, string | undefined>>,
  internalSecret: string,
): Promise<Result<ClientDirectory, AppError<'VALIDATION_FAILED'>>> => {
  try {
    return parseClientDirectory(await readFile(path, 'utf8'), env, internalSecret);
  } catch {
    return invalid('inference-clients.yaml could not be read');
  }
};
