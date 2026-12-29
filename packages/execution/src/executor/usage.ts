import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { z } from 'zod';

const usageEntrySchema = z.strictObject({
  at: z.iso.datetime(),
  taskId: z.string(),
  runtimeId: z.string(),
  outcome: z.string(),
  tokensIn: z.int().nonnegative(),
  tokensOut: z.int().nonnegative(),
  durationMs: z.number().nonnegative(),
});
export type UsageEntry = z.infer<typeof usageEntrySchema>;
export type DailyUsage = { readonly requests: number; readonly tokens: number };

export type UsageLedger = {
  readonly record: (entry: UsageEntry) => Promise<void>;
  // Totals for the UTC day containing `now`.
  readonly today: (runtimeId: string, now: Date) => DailyUsage;
};

const dayKey = (iso: string, runtimeId: string) => `${iso.slice(0, 10)} ${runtimeId}`;

export const createMemoryLedger = (initial: readonly UsageEntry[] = []): UsageLedger => {
  const totals = new Map<string, DailyUsage>();
  const add = (entry: UsageEntry) => {
    const key = dayKey(entry.at, entry.runtimeId);
    const { requests, tokens } = totals.get(key) ?? { requests: 0, tokens: 0 };
    totals.set(key, {
      requests: requests + 1,
      tokens: tokens + entry.tokensIn + entry.tokensOut,
    });
  };
  initial.forEach(add);
  return {
    record: (entry) => {
      add(entry);
      return Promise.resolve();
    },
    today: (runtimeId, now) =>
      totals.get(dayKey(now.toISOString(), runtimeId)) ?? { requests: 0, tokens: 0 },
  };
};

const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Append-only JSON lines, so daily limits survive a restart. One writing process per file.
 * An unreadable line throws: guessing usage could exceed a provider limit.
 */
export const openFileLedger = async (path: string): Promise<UsageLedger> => {
  const text = await readFile(path, 'utf8').catch((error: unknown) => {
    if (isMissing(error)) return '';
    throw error;
  });
  const entries = text
    .split('\n')
    .filter(Boolean)
    .map((line) => usageEntrySchema.parse(JSON.parse(line)));
  await mkdir(dirname(path), { recursive: true });
  const memory = createMemoryLedger(entries);
  return {
    today: memory.today,
    record: async (entry) => {
      await memory.record(entry);
      await appendFile(path, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    },
  };
};
