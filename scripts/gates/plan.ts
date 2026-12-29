// Local quality gates (#141). The push gate's steps are expanded from the `check` script, so
// adding a step to `pnpm check` adds it to the gate: there is no second list to keep in sync.
export type Scripts = Readonly<Record<string, string>>;

/** Expands `a && pnpm b` chains into the commands that actually run, in order. */
export function expandScript(
  scripts: Scripts,
  name: string,
  parents: readonly string[] = [],
): string[] {
  const body = scripts[name];
  if (body === undefined) throw new Error(`Unknown package script: ${name}`);
  if (parents.includes(name)) throw new Error(`Recursive package script: ${name}`);
  return body.split(' && ').flatMap((segment) => {
    const command = segment.trim();
    const reference = /^pnpm (?:run )?([\w:.-]+)$/.exec(command)?.[1];
    return reference !== undefined && scripts[reference] !== undefined
      ? expandScript(scripts, reference, [...parents, name])
      : [command];
  });
}

export type PushState = Readonly<{ head: string; dirty: boolean }>;
const ZERO = /^0+$/;

/**
 * Hosted CI tested a clean checkout of the pushed commit. The gate tests the working tree, so it
 * is equivalent only when the tree is clean and the pushed commit is HEAD.
 * Input lines: `<local ref> <local sha> <remote ref> <remote sha>` (githooks pre-push).
 */
export function pushProblems(
  input: string,
  state: PushState,
): { run: boolean; problems: string[] } {
  const updates = input
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length === 4)
    .map(([localRef = '', localSha = '', remoteRef = '']) => ({ localRef, localSha, remoteRef }));
  const problems = updates
    .filter(({ remoteRef }) => remoteRef === 'refs/heads/main')
    .map(() => 'direct pushes to main are not allowed: push the task branch and open a PR');
  const pushed = updates.filter(({ localSha }) => !ZERO.test(localSha));
  if (pushed.length === 0) return { run: false, problems };
  for (const { localRef, localSha } of pushed)
    if (localSha !== state.head)
      problems.push(`${localRef} is not the checked-out commit: push it from its own worktree`);
  if (state.dirty)
    problems.push('the working tree has uncommitted or untracked files: commit or remove them');
  return { run: true, problems };
}

/** A skipped integration test is a gate failure: hosted CI always had its services. */
export function skippedTests(output: string): number {
  const match = /^(?:ℹ|#) skipped (\d+)$/m.exec(output);
  return match?.[1] === undefined ? Number.NaN : Number(match[1]);
}
