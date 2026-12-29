import { readdir, realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';

const SECRET_FILE = /^\.env(?!\.example$)(\..+)?$/;

/**
 * A workspace is approved when its real path is an approved root or inside one, and it holds no
 * `.env` file at its top level. Agents should get a clean worktree, not the owner's checkout.
 */
export const createWorkspaceCheck =
  (approvedRoots: readonly string[]) =>
  async (workspace: string): Promise<boolean> => {
    if (!isAbsolute(workspace)) return false;
    try {
      const real = await realpath(workspace);
      // The agent runs in the path as given, so a link that could be repointed is refused.
      if (real !== workspace) return false;
      const roots = await Promise.all(approvedRoots.map((root) => realpath(root)));
      const inside = roots.some((root) => {
        const path = relative(root, real);
        return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
      });
      return inside && !(await readdir(real)).some((name) => SECRET_FILE.test(name));
    } catch {
      return false;
    }
  };
