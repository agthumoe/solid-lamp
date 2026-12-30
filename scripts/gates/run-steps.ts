import { spawn } from 'node:child_process';
import { delimiter, join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export type Step = Readonly<{
  name: string;
  command: string;
  env?: Readonly<Record<string, string>>;
  /** Hard limit; the step and everything it started are stopped when it passes. */
  timeoutMs?: number;
}>;
export type StepResult = Readonly<{ name: string; ok: boolean; output: string; ms: number }>;

/** Far above the slowest step (about 15 s), so reaching it means stuck, not slow. */
export const STEP_TIMEOUT_MS = 120_000;
const KILL_GRACE_MS = 2_000;

const running = new Set<number>();
const cleanups = new Set<() => Promise<void>>();

/** Signals the step's whole process group, so test runners and their children stop too. */
function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // The group has already gone.
  }
}

// Steps run in their own process groups, so Ctrl-C in the terminal does not reach them.
const interrupted = () => {
  for (const pid of running) signalGroup(pid, 'SIGKILL');
  void Promise.allSettled([...cleanups].map((cleanup) => cleanup())).then(() => process.exit(130));
};

/** Registers work to do if the gate is interrupted. Returns the function that unregisters it. */
export function onInterrupt(cleanup: () => Promise<void>): () => void {
  if (cleanups.size === 0)
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, interrupted);
  cleanups.add(cleanup);
  return () => {
    cleanups.delete(cleanup);
    if (cleanups.size === 0)
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
        process.off(signal, interrupted);
  };
}

/** Git exports GIT_DIR and friends to hooks; they would redirect any git call made by a test. */
export function stepEnv(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  );
  const path = `${join(ROOT, 'node_modules/.bin')}${delimiter}${process.env.PATH ?? ''}`;
  return { ...env, PATH: path, ...extra };
}

export function runStep(step: Step): Promise<StepResult> {
  const started = performance.now();
  const limit = step.timeoutMs ?? STEP_TIMEOUT_MS;
  return new Promise((done) => {
    const release = onInterrupt(() => Promise.resolve());
    const child = spawn(step.command, {
      cwd: ROOT,
      env: stepEnv(step.env),
      shell: true,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const { pid } = child;
    if (pid !== undefined) running.add(pid);
    const chunks: Buffer[] = [];
    let stuck = false;
    let forceKill: NodeJS.Timeout | undefined;
    const kill = () => {
      if (pid !== undefined) signalGroup(pid, 'SIGKILL');
      // A process that left the group could still hold the pipes open; do not wait for it.
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const timer = setTimeout(() => {
      stuck = true;
      if (pid !== undefined) signalGroup(pid, 'SIGTERM');
      forceKill = setTimeout(kill, KILL_GRACE_MS);
    }, limit);
    const finish = (ok: boolean, extra = '') => {
      clearTimeout(timer);
      clearTimeout(forceKill);
      if (stuck) kill();
      if (pid !== undefined) running.delete(pid);
      release();
      const note = stuck
        ? `\nSTUCK: cancelled after ${limit / 1000}s. The last output above shows where it stopped; find the cause before running it again.`
        : '';
      const output = Buffer.concat(chunks).toString('utf8') + extra + note;
      done({ name: step.name, ok, output, ms: Math.round(performance.now() - started) });
    };
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', (error) => finish(false, error.message));
    child.on('close', (code) => finish(code === 0 && !stuck));
  });
}

/** Runs every step, at most `limit` at once, and keeps going after a failure to report them all. */
export async function runSteps(
  steps: readonly Step[],
  limit: number,
  report: (result: StepResult) => void,
): Promise<StepResult[]> {
  const queue = [...steps];
  const results: StepResult[] = [];
  const lane = async () => {
    for (let step = queue.shift(); step !== undefined; step = queue.shift()) {
      const result = await runStep(step);
      results.push(result);
      report(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, lane));
  return results;
}
