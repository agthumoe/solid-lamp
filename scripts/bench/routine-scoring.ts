import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

const base = { id: z.string().regex(/^[a-z]+-\d+$/), input: z.string().min(1) };
const exactCase = z.strictObject({ ...base, expected: z.record(z.string(), z.unknown()) });
const textCase = z.strictObject({
  ...base,
  include: z.array(z.string()).min(1),
  exclude: z.array(z.string()),
  maxChars: z.int().positive(),
  reference: z.string(), // an answer that must pass; proves the case can be solved
});
export const routineSuiteSchema = z.strictObject({
  description: z.string(),
  suites: z
    .array(
      z.strictObject({
        type: z.string(),
        system: z.string(),
        schema: z.record(z.string(), z.unknown()),
        cases: z.array(z.union([exactCase, textCase])).min(5),
      }),
    )
    .min(1),
});
export type RoutineCase = z.infer<typeof exactCase> | z.infer<typeof textCase>;

const parse = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/** Scores by fixed rules, never by a model, so results are repeatable. */
export const scoreRoutine = (entry: RoutineCase, raw: string): boolean => {
  const value = parse(raw);
  if ('expected' in entry) return isDeepStrictEqual(value, entry.expected);
  const answer = z.strictObject({ text: z.string() }).safeParse(value);
  if (!answer.success || answer.data.text.length > entry.maxChars) return false;
  const text = answer.data.text.toLowerCase();
  // Whole words, so "3" is not found inside "13" or "2.3".
  const has = (part: string) => {
    const escaped = part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\w.])${escaped}(?!\\w|\\.\\d)`).test(text);
  };
  return entry.include.every(has) && !entry.exclude.some(has);
};

export type TypeResult = { readonly type: string; readonly passed: number; readonly total: number };

/** A model passes a task type at 80% or better and, for a candidate, no worse than the baseline. */
export const verdicts = (results: readonly TypeResult[], baseline?: readonly TypeResult[]) =>
  results.map(({ type, passed, total }) => {
    const reference = baseline?.find((result) => result.type === type);
    const rate = passed / total;
    const pass = rate >= 0.8 && (!reference || rate >= reference.passed / reference.total);
    return { type, passed, total, verdict: pass ? ('passed' as const) : ('failed' as const) };
  });
