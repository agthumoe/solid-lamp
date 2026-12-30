// Runs `pnpm test:int` against throwaway Postgres and Redis containers (synthetic data only), the
// local replacement for the hosted workflow's service containers (#141). It never touches the
// compose services, their volumes or .env.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { skippedTests } from './plan.ts';
import { redisAnswers } from './probe.ts';
import { onInterrupt, runStep, type StepResult } from './run-steps.ts';
import { readScripts } from './scripts.ts';

const exec = promisify(execFile);
// Same images and digests as the retired hosted job.
const POSTGRES =
  'pgvector/pgvector:0.8.7-pg17@sha256:ac08538c6f8b9904c33c8224c5e5706dbe760aca29db1d096972b4052c22a75d';
const REDIS =
  'redis:8.8.3-alpine@sha256:0b2b77d3ea5078274795e3177cdbdada8b96316684a38911d528534ed679b5ec';
const READY_MS = 60_000;
const PROBE_MS = 5_000;
const SUITE_MS = 180_000;
const DOCKER_MS = 30_000;
// The first start on a machine also downloads the image.
const START_MS = 300_000;

const dockerWithin = async (timeout: number, ...args: string[]) =>
  (await exec('docker', args, { timeout, killSignal: 'SIGKILL' })).stdout.trim();
const docker = (...args: string[]) => dockerWithin(DOCKER_MS, ...args);

async function start(image: string, port: number, env: readonly string[]): Promise<string> {
  // `127.0.0.1::port` publishes on a free loopback port, so parallel worktrees do not collide.
  return dockerWithin(
    START_MS,
    ...['run', '--detach', '--rm', '--label', 'aetherion.gate=integration'],
    ...['--publish', `127.0.0.1::${port}`, ...env.flatMap((pair) => ['--env', pair]), image],
  );
}

async function waitFor(id: string, probe: readonly string[]): Promise<void> {
  const deadline = performance.now() + READY_MS;
  while (performance.now() < deadline) {
    try {
      await dockerWithin(PROBE_MS, 'exec', id, ...probe);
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
  let pending: Promise<string> | undefined;
  let interrupted = false;
  const launch = async (image: string, port: number, env: readonly string[]) => {
    pending = start(image, port, env);
    const id = await pending;
    containers.push(id);
    pending = undefined;
    if (interrupted) throw new Error('Integration startup interrupted');
    return id;
  };
  const cleanup = async () => {
    const ids = containers.splice(0);
    if (ids.length > 0) await docker('rm', '--force', '--volumes', ...ids);
  };
  const release = onInterrupt(async () => {
    interrupted = true;
    await pending?.catch(() => undefined);
    await cleanup();
  });
  try {
    const postgres = await launch(POSTGRES, 5432, [`POSTGRES_PASSWORD=${password}`]);
    const redis = await launch(REDIS, 6379, []);

    // Over TCP: the image's init phase listens on the Unix socket only, before the real start.
    await waitFor(postgres, ['pg_isready', '--host', '127.0.0.1', '--username', 'postgres']);
    await waitFor(redis, ['redis-cli', 'ping']);
    const redisAddress = await docker('port', redis, '6379/tcp');
    if (!(await redisAnswers(redisAddress, PROBE_MS)))
      throw new Error(
        'the containers run but do not answer from this machine; a VPN that blocks local network traffic does this',
      );
    const result = await runStep({
      name,
      command,
      timeoutMs: SUITE_MS,
      env: {
        AETHERION_TEST_DATABASE_URL: `postgres://postgres:${password}@${await docker('port', postgres, '5432/tcp')}/postgres`,
        AETHERION_TEST_REDIS_URL: `redis://${redisAddress}`,
        AETHERION_PG_CONTAINER: postgres,
      },
    });
    const skipped = skippedTests(result.output);
    if (skipped === 0) return result;
    return { ...result, ok: false, output: `${result.output}\nskipped tests: ${skipped}` };
  } catch (error) {
    const output = `Integration tests could not run (they need Docker): ${error instanceof Error ? error.message : String(error)}`;
    return { name, ok: false, output, ms: Math.round(performance.now() - started) };
  } finally {
    if (!interrupted) await cleanup();
    release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await runIntegration();
  console.log(result.output);
  process.exitCode = result.ok ? 0 : 1;
}
