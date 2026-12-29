import { err, ok, type Result } from '@aetherion/shared';
import { z } from 'zod';

import type { AgentOutput, AgentTask } from '../contracts/agent-task.ts';
import { runtimeError, type RuntimeError } from '../registry/runtime.ts';

/** How to call one CLI safely and read its answer. Permission-bypass flags are never used. */
export type AgentCli = {
  readonly command: string;
  readonly args: (task: AgentTask) => readonly string[];
  readonly parse: (stdout: string) => Result<AgentOutput, RuntimeError>;
};

const count = z.int().nonnegative().catch(0);
const unreadable = () => err(runtimeError('INVALID_OUTPUT', 'agent output was not readable'));

const json = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const claudeResult = z.object({
  type: z.literal('result'),
  is_error: z.boolean(),
  result: z.string().default(''),
  usage: z
    .object({
      input_tokens: count,
      cache_creation_input_tokens: count,
      cache_read_input_tokens: count,
      output_tokens: count,
    })
    .optional(),
});

/** Restricted mode ignores settings files and removes the tools that run commands. */
export const claudeCodeCli: AgentCli = {
  command: 'claude',
  args: ({ mode }) => [
    '--print',
    '--output-format',
    'json',
    '--restricted',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--permission-prompts',
    'none',
    '--permission-mode',
    mode === 'read-only' ? 'dontAsk' : 'acceptEdits',
    '--tools',
    mode === 'read-only' ? 'Read,Glob,Grep' : 'Read,Glob,Grep,Edit,Write',
  ],
  parse: (stdout) => {
    const parsed = claudeResult.safeParse(json(stdout));
    if (!parsed.success) return unreadable();
    const { is_error, result, usage } = parsed.data;
    if (is_error) return err(runtimeError('FAILED', 'agent reported an error'));
    return ok({
      report: result,
      tokensIn: usage
        ? usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens
        : 0,
      tokensOut: usage?.output_tokens ?? 0,
    });
  },
};

const codexEvent = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('item.completed'),
    item: z.object({ type: z.string(), text: z.string().optional() }),
  }),
  z.object({
    type: z.literal('turn.completed'),
    usage: z.object({ input_tokens: count, output_tokens: count }),
  }),
  z.object({ type: z.literal('turn.failed') }),
]);

/** The sandbox flag is always explicit; the owner's Codex config and rules are not loaded. */
export const codexCli: AgentCli = {
  command: 'codex',
  args: ({ mode }) => [
    'exec',
    '--json',
    '--ephemeral',
    '--ignore-user-config',
    '--ignore-rules',
    '--sandbox',
    mode === 'read-only' ? 'read-only' : 'workspace-write',
    '-',
  ],
  parse: (stdout) => {
    let report: string | undefined;
    let usage = { input_tokens: 0, output_tokens: 0 };
    for (const line of stdout.split('\n')) {
      const event = codexEvent.safeParse(json(line)); // other event types are progress only
      if (!event.success) continue;
      if (event.data.type === 'turn.failed')
        return err(runtimeError('FAILED', 'agent reported an error'));
      if (event.data.type === 'turn.completed') usage = event.data.usage;
      else if (event.data.item.type === 'agent_message') report = event.data.item.text;
    }
    return report === undefined
      ? unreadable()
      : ok({ report, tokensIn: usage.input_tokens, tokensOut: usage.output_tokens });
  },
};

const geminiResult = z.object({
  response: z.string().nullish(),
  error: z.unknown().optional(),
  stats: z
    .object({
      models: z
        .record(z.string(), z.object({ tokens: z.object({ prompt: count, candidates: count }) }))
        .catch({}),
    })
    .optional(),
});

/** Plan mode is read-only. Folder trust is not skipped: an untrusted workspace fails. */
export const geminiCli: AgentCli = {
  command: 'gemini',
  args: ({ mode }) => [
    '--prompt',
    'Carry out the instruction given on standard input.',
    '--output-format',
    'json',
    '--approval-mode',
    mode === 'read-only' ? 'plan' : 'auto_edit',
    '--extensions',
    'none',
    '--allowed-mcp-server-names',
    'none',
  ],
  parse: (stdout) => {
    const parsed = geminiResult.safeParse(json(stdout));
    if (!parsed.success) return unreadable();
    const { response, error, stats } = parsed.data;
    if (error) return err(runtimeError('FAILED', 'agent reported an error'));
    if (typeof response !== 'string') return unreadable();
    const models = Object.values(stats?.models ?? {});
    return ok({
      report: response,
      tokensIn: models.reduce((sum, { tokens }) => sum + tokens.prompt, 0),
      tokensOut: models.reduce((sum, { tokens }) => sum + tokens.candidates, 0),
    });
  },
};
