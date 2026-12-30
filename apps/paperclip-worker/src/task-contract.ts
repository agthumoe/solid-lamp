import { DATA_CLASSES, TASK_TYPES } from '@aetherion/execution';
import { z } from 'zod';

/** Names registered in Paperclip as company schemas; Paperclip checks blocks against them. */
export const TASK_SCHEMA = 'aetherion-task';
export const RESULT_SCHEMA = 'aetherion-result';
export const SCHEMA_VERSION = 1;

/**
 * What a local worker needs besides the issue's title and description. Assignment, dependencies,
 * status, budget and approval stay in Paperclip's own fields.
 */
export const taskContractSchema = z.strictObject({
  type: z.enum(TASK_TYPES),
  // Set by whoever creates the task, from the data's source. Missing means private.
  dataClass: z.enum(DATA_CLASSES).default('private'),
  acceptance: z.array(z.string().min(1).max(500)).min(1).max(20),
  // With labels, the answer must be exactly one of them.
  labels: z.array(z.string().min(1).max(64)).min(2).max(50).optional(),
  timeoutMs: z.int().min(1_000).max(600_000).default(120_000),
  maxTokens: z.int().min(256).max(64_000).default(16_000),
});
export type TaskContract = z.infer<typeof taskContractSchema>;

export const resultSchema = z.strictObject({
  outcome: z.literal('completed'),
  runtime: z.string().min(1).max(64),
  answer: z.string().min(1).max(60_000),
  tokensIn: z.int().nonnegative(),
  tokensOut: z.int().nonnegative(),
});
export type TaskResult = z.infer<typeof resultSchema>;

export const companySchemas = () =>
  [
    { name: TASK_SCHEMA, schema: taskContractSchema, io: 'input' as const },
    { name: RESULT_SCHEMA, schema: resultSchema, io: 'output' as const },
  ].map(({ name, schema, io }) => ({
    name,
    version: SCHEMA_VERSION,
    jsonSchema: z.toJSONSchema(schema, { io }),
  }));
