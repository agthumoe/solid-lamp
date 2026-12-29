import { z } from 'zod';

import { taskFields } from './common.ts';

/** A full coding-agent run: an instruction and an approved workspace in, a report out. */
export const agentTaskSchema = z.strictObject({
  kind: z.literal('agent'),
  ...taskFields,
  instruction: z.string().min(1).max(200_000),
  workspace: z.string().min(1).max(4096),
  mode: z.enum(['read-only', 'workspace-write']).default('read-only'),
});

export type AgentTask = z.infer<typeof agentTaskSchema>;
export type AgentTaskInput = z.input<typeof agentTaskSchema>;

export type AgentOutput = {
  // The agent's own account of its work: a claim to check, not proof.
  readonly report: string;
  readonly tokensIn: number;
  readonly tokensOut: number;
};
