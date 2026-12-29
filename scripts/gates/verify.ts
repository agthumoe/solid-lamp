// The full local gate (#141): lockfile, every `pnpm check` step and the integration suite.
// `pnpm verify` runs it by hand; `.husky/pre-push` runs it with `--hook`, which adds the
// pushed-commit rules and reads the ref updates from stdin.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

import { runIntegration } from './integration.ts';
import { expandScript, pushProblems } from './plan.ts';
import { ROOT, runStep, runSteps, type StepResult } from './run-steps.ts';
import { readScripts } from './scripts.ts';

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();

const report = ({ name, ok, output, ms }: StepResult) => {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${(ms / 1000).toFixed(1).padStart(5)}s  ${name}`);
  if (!ok) console.log(output);
};

if (process.argv.includes('--hook')) {
  const { run, problems } = pushProblems(readFileSync(0, 'utf8'), {
    head: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain') !== '',
  });
  if (problems.length > 0) {
    console.error(`Push refused:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  if (!run) process.exit(0);
}

const steps = expandScript(readScripts(), 'check').map((command) => ({ name: command, command }));
// Some steps are themselves parallel (`node --test`), so stay well below the core count.
const limit = Math.min(4, Math.ceil(availableParallelism() / 2));
const integration = runIntegration().then((result) => {
  report(result);
  return result;
});
const lockfile = await runStep({
  name: 'lockfile matches manifests',
  // corepack resolves the version pinned in package.json even when pnpm is not on PATH.
  command: 'corepack pnpm install --frozen-lockfile --lockfile-only --ignore-scripts',
});
report(lockfile);
const results = [lockfile, ...(await runSteps(steps, limit, report)), await integration];
const failed = results.filter(({ ok }) => !ok);
console.log(
  `${git('rev-parse', 'HEAD')}: ${results.length - failed.length}/${results.length} steps pass`,
);
if (failed.length > 0) {
  console.error(`Failed: ${failed.map(({ name }) => name).join('; ')}`);
  process.exitCode = 1;
}
