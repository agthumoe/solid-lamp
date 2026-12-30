import { chatMessageSchema, chatToolSchema } from '@aetherion/llm';
import { z } from 'zod';

import { runtimeIdSchema, taskFields } from './common.ts';

/** Messages in, text or JSON out. Never carries a workspace or an agent mode. */
export const inferenceTaskSchema = z.strictObject({
  kind: z.literal('inference'),
  ...taskFields,
  messages: z.array(chatMessageSchema).min(1).max(256),
  tools: z.array(chatToolSchema).max(64).optional(),
  priority: z.enum(['interactive', 'background']).default('background'),
  // The only way an external API is ever considered: the request names it.
  externalRuntimeId: runtimeIdSchema.optional(),
});

export type InferenceTask = z.infer<typeof inferenceTaskSchema>;
export type InferenceTaskInput = z.input<typeof inferenceTaskSchema>;

export type InferenceOutput = {
  readonly text: string;
  readonly toolCalls: readonly { readonly name: string; readonly arguments?: unknown }[];
  // True when the model stopped at a length limit, so the text is cut short.
  readonly truncated: boolean;
  readonly tokensIn: number;
  readonly tokensOut: number;
};
