import { z } from 'zod';

export const TASK_TYPES = [
  'classification',
  'summarization',
  'extraction',
  'prioritization',
  'categorization',
  'query_routing',
  'synthesis',
  'complex_reasoning',
  'software_engineering',
  'tool_workflow',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const DATA_CLASSES = ['public', 'approved-code', 'internal', 'private'] as const;
export type DataClass = (typeof DATA_CLASSES)[number];

export const CAPABILITIES = [
  'text',
  'json',
  'tools',
  'vision',
  'reasoning',
  'repo_read',
  'repo_write',
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const runtimeIdSchema = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,63}$/);

export const budgetSchema = z.strictObject({
  timeoutMs: z
    .int()
    .min(100)
    .max(15 * 60_000),
  // Input estimate plus output, summed over every attempt of the task.
  maxTokens: z.int().min(1).max(2_000_000),
});

export const taskFields = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  type: z.enum(TASK_TYPES),
  complexity: z.enum(['low', 'medium', 'high']).default('low'),
  // Set by the caller from the data's source. Unlabelled data is treated as private.
  dataClass: z.enum(DATA_CLASSES).default('private'),
  requires: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
  budget: budgetSchema,
};
