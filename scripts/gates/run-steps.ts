import { spawn } from 'node:child_process';
import { delimiter, join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export type Step = Readonly<{
  name: string;
  command: string;
  env?: Readonly<Record<string, string>>;
}>;
export type StepResult = Readonly<{ name: string; ok: boolean; output: string; ms: number }>;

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
  return new Promise((done) => {
    const child = spawn(step.command, {
      cwd: ROOT,
      env: stepEnv(step.env),
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    const finish = (ok: boolean, extra = '') => {
      const output = Buffer.concat(chunks).toString('utf8') + extra;
      done({ name: step.name, ok, output, ms: Math.round(performance.now() - started) });
    };
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', (error) => finish(false, error.message));
    child.on('close', (code) => finish(code === 0));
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
