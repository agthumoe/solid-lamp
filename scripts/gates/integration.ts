// Runs `pnpm test:int` against throwaway Postgres and Redis containers (synthetic data only), the
// local replacement for the hosted workflow's service containers (#141). It never touches the
// compose services, their volumes or .env.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { skippedTests } from './plan.ts';
import { runStep, type StepResult } from './run-steps.ts';
import { readScripts } from './scripts.ts';

const exec = promisify(execFile);
// Same images and digests as the retired hosted job.
const POSTGRES =
  'pgvector/pgvector:0.8.7-pg17@sha256:ac08538c6f8b9904c33c8224c5e5706dbe760aca29db1d096972b4052c22a75d';
const REDIS =
  'redis:8.8.3-alpine@sha256:0b2b77d3ea5078274795e3177cdbdada8b96316684a38911d528534ed679b5ec';
const READY_ATTEMPTS = 120;

const docker = async (...args: string[]) => (await exec('docker', args)).stdout.trim();

async function start(image: string, port: number, env: readonly string[]): Promise<string> {
  // `127.0.0.1::port` publishes on a free loopback port, so parallel worktrees do not collide.
  return docker(
    ...['run', '--detach', '--rm', '--label', 'aetherion.gate=integration'],
    ...['--publish', `127.0.0.1::${port}`, ...env.flatMap((pair) => ['--env', pair]), image],
  );
}

async function waitFor(id: string, probe: readonly string[]): Promise<void> {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
    try {
      await docker('exec', id, ...probe);
      return;
    } catch {
      await delay(500);
    }
  }
  throw new Error(`container ${id.slice(0, 12)} did not become ready`);
}

export async function runIntegration(): Promise<StepResult> {
  const name = 'test:int (throwaway containers)';
  const started = performance.now();
  const command = readScripts()['test:int'];
  if (command === undefined) throw new Error('missing package script test:int');
  const containers: string[] = [];
  const password = randomBytes(16).toString('hex');
  const cleanup = async () => {
    const ids = containers.splice(0);
    if (ids.length > 0) await docker('rm', '--force', '--volumes', ...ids);
  };
  let starting = true;
  let cancelled = false;
  const interrupted = () => {
    cancelled = true;
    if (!starting) void cleanup().finally(() => process.exit(130));
  };
  const launch = async (image: string, port: number, env: readonly string[]) => {
    const id = await start(image, port, env);
    containers.push(id);
    if (cancelled) throw new Error('Integration startup interrupted');
    return id;
  };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  try {
    const postgres = await launch(POSTGRES, 5432, [`POSTGRES_PASSWORD=${password}`]);
    const redis = await launch(REDIS, 6379, []);
    starting = false;
    // Over TCP: the image's init phase listens on the Unix socket only, before the real start.
    await waitFor(postgres, ['pg_isready', '--host', '127.0.0.1', '--username', 'postgres']);
    await waitFor(redis, ['redis-cli', 'ping']);
    const result = await runStep({
      name,
      command,
      env: {
        AETHERION_TEST_DATABASE_URL: `postgres://postgres:${password}@${await docker('port', postgres, '5432/tcp')}/postgres`,
        AETHERION_TEST_REDIS_URL: `redis://${await docker('port', redis, '6379/tcp')}`,
        AETHERION_PG_CONTAINER: postgres,
      },
    });
    const skipped = skippedTests(result.output);
    if (skipped === 0) return result;
    return { ...result, ok: false, output: `${result.output}\nskipped tests: ${skipped}` };
  } catch (error) {
    const output = `Docker is required for integration tests: ${error instanceof Error ? error.message : String(error)}`;
    return { name, ok: false, output, ms: Math.round(performance.now() - started) };
  } finally {
    process.off('SIGINT', interrupted);
    process.off('SIGTERM', interrupted);
    await cleanup();
    if (cancelled && starting) process.exit(130);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await runIntegration();
  console.log(result.output);
  process.exitCode = result.ok ? 0 : 1;
}
