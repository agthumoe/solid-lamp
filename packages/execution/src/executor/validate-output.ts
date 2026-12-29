import { z } from 'zod';

import type { InferenceOutput } from '../contracts/inference-task.ts';

/** `accept` is the caller's quality check; return false to try a stronger eligible runtime. */
export type OutputContract<T> = {
  readonly schema: z.ZodType<T>;
  readonly accept?: (value: T) => boolean;
};

export type Validated<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly outcome: 'schema_failed' | 'quality_failed' };

export const toJsonSchema = (schema: z.ZodType): Record<string, unknown> =>
  z.toJSONSchema(schema, { io: 'input' });

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// Strict on purpose: prose around the JSON means the model did not follow the contract.
export const validateOutput = <T>(
  output: InferenceOutput,
  contract: OutputContract<T>,
): Validated<T> => {
  const parsed = output.truncated
    ? undefined
    : contract.schema.safeParse(parseJson(output.text.trim()));
  if (!parsed?.success) return { ok: false, outcome: 'schema_failed' };
  return contract.accept && !contract.accept(parsed.data)
    ? { ok: false, outcome: 'quality_failed' }
    : { ok: true, value: parsed.data };
};
