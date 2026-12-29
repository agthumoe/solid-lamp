import { err } from '@aetherion/shared';

import { runtimeError, type AgentRuntime, type RuntimeDescriptor } from '../registry/runtime.ts';
import type { AgentCli } from './agent-clis.ts';
import type { ProcessRunner } from './run-process.ts';

export type AgentRuntimeOptions = {
  readonly descriptor: RuntimeDescriptor;
  readonly cli: AgentCli;
  readonly runner: ProcessRunner;
  // A home folder used only by agent runs, holding their login and none of the owner's connectors.
  readonly home: string;
  readonly path: string;
};

/**
 * Runs a coding agent as a child process. The environment is built from nothing, so no API key,
 * database URL or service secret reaches it, and a login can never turn into metered API use.
 */
export const createAgentRuntime = (options: AgentRuntimeOptions): AgentRuntime => {
  const env = { PATH: options.path, HOME: options.home, LANG: 'C.UTF-8', NO_COLOR: '1' };
  return {
    contract: 'agent',
    descriptor: options.descriptor,
    health: async (signal) => {
      const { command } = options.cli;
      const request = { command, args: ['--version'], cwd: options.home, env, stdin: '', signal };
      const result = await options.runner(request);
      return { status: result.status === 'exited' && result.code === 0 ? 'ready' : 'down' };
    },
    run: async (task, { signal }) => {
      const result = await options.runner({
        command: options.cli.command,
        args: options.cli.args(task),
        cwd: task.workspace,
        env,
        stdin: task.instruction,
        signal,
      });
      if (result.status === 'stopped') return err(runtimeError('CANCELLED', 'agent was stopped'));
      if (result.status !== 'exited')
        return err(runtimeError('FAILED', `agent process: ${result.status}`));
      const output = options.cli.parse(result.stdout);
      // A nonzero exit is a failure even when some output was readable.
      return output.ok && result.code !== 0
        ? err(runtimeError('FAILED', 'agent exited with an error'))
        : output;
    },
  };
};
