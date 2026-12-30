import { spawn } from 'node:child_process';

export type ProcessRequest = {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  // The complete environment: nothing is inherited.
  readonly env: Readonly<Record<string, string>>;
  readonly stdin: string;
  readonly signal: AbortSignal;
};
export type ProcessResult =
  | { readonly status: 'exited'; readonly code: number | null; readonly stdout: string }
  | { readonly status: 'not_started' }
  | { readonly status: 'stopped' }
  | { readonly status: 'too_much_output' };
export type ProcessRunner = (request: ProcessRequest) => Promise<ProcessResult>;

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
const KILL_AFTER_MS = 5_000;

/**
 * Runs one program without a shell, in its own process group so that stopping it also stops
 * whatever it started. stderr is discarded: it can hold paths or prompts.
 */
export const runProcess: ProcessRunner = (request) =>
  new Promise((resolve) => {
    if (request.signal.aborted) return resolve({ status: 'stopped' });
    const child = spawn(request.command, [...request.args], {
      cwd: request.cwd,
      env: { ...request.env },
      stdio: ['pipe', 'pipe', 'ignore'],
      detached: true,
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let ended: 'stopped' | 'too_much_output' | undefined;
    let forceTimer: NodeJS.Timeout | undefined;
    const kill = (name: NodeJS.Signals) => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, name);
      } catch {
        // The group has already exited.
      }
    };
    const stop = (reason: 'stopped' | 'too_much_output') => {
      if (ended) return;
      ended = reason;
      kill('SIGTERM');
      forceTimer = setTimeout(() => kill('SIGKILL'), KILL_AFTER_MS);
    };
    const onAbort = () => stop('stopped');
    const settle = (result: ProcessResult) => {
      clearTimeout(forceTimer);
      request.signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    request.signal.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) stop('too_much_output');
      else chunks.push(chunk);
    });
    child.once('error', () => settle({ status: 'not_started' }));
    child.once('close', (code) => {
      // A child that outlived its parent in the group must not keep running.
      if (ended) kill('SIGKILL');
      settle(
        ended
          ? { status: ended }
          : { status: 'exited', code, stdout: Buffer.concat(chunks).toString('utf8') },
      );
    });
    // The program may exit without reading its input.
    child.stdin.on('error', () => undefined);
    child.stdin.end(request.stdin);
  });
