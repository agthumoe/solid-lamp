// Runtime-native subagent files are generated from `.agents/agents/*.md` (#141). Antigravity
// reads that directory itself; Claude Code, Codex and Gemini CLI need their own formats.
import { parse } from 'yaml';
import { z } from 'zod';

const frontmatter = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().min(20).max(400),
});
export type Agent = z.infer<typeof frontmatter> & { body: string };

/** Roles that must not edit files. Unlisted roles inherit the runtime's normal tools. */
const READ_ONLY = new Set(['architect', 'reviewer', 'security-reviewer', 'verifier']);
/** The architect only reads; the other read-only roles also run commands (git diff, tests). */
const NO_SHELL = new Set(['architect']);

export function parseAgent(file: string, text: string): Agent {
  const match = /^---\n([\s\S]*?)\n---\n\n([\s\S]+)$/.exec(text);
  if (match?.[1] === undefined || match[2] === undefined)
    throw new Error(`${file}: missing frontmatter or body`);
  const meta = frontmatter.parse(parse(match[1]));
  if (`${meta.name}.md` !== file) throw new Error(`${file}: name must match the file name`);
  return { ...meta, body: match[2].trimEnd() };
}

const note = (name: string) =>
  `Generated from .agents/agents/${name}.md by pnpm agents:sync. Do not edit.`;

function markdown(agent: Agent, tools: readonly string[] | undefined, inline: boolean): string {
  const list =
    tools &&
    (inline
      ? `tools: ${tools.join(', ')}`
      : `tools:\n${tools.map((tool) => `  - ${tool}`).join('\n')}`);
  const head = [`name: ${agent.name}`, `description: ${JSON.stringify(agent.description)}`, list];
  return `---\n${head.filter(Boolean).join('\n')}\n---\n\n<!-- ${note(agent.name)} -->\n\n${agent.body}\n`;
}

function toml(agent: Agent): string {
  // A TOML literal string has no escapes, so it only has to be free of its own delimiter.
  if (agent.body.includes("'''")) throw new Error(`${agent.name}: body contains '''`);
  const access = READ_ONLY.has(agent.name)
    ? '\n\nThis role is read-only: do not create, edit or delete files, or change Git or GitHub state.'
    : '';
  return `# ${note(agent.name)}\nname = ${JSON.stringify(agent.name)}\ndescription = ${JSON.stringify(agent.description)}\ndeveloper_instructions = '''\n${agent.body}${access}\n'''\n`;
}

/** Relative path → content for every generated adapter of one agent. */
export function renderAdapters(agent: Agent): Record<string, string> {
  const readOnly = READ_ONLY.has(agent.name);
  const shell = !NO_SHELL.has(agent.name);
  const claude = readOnly ? ['Read', 'Glob', 'Grep', ...(shell ? ['Bash'] : [])] : undefined;
  const gemini = readOnly
    ? [
        'read_file',
        'list_directory',
        'glob',
        'grep_search',
        ...(shell ? ['run_shell_command'] : []),
      ]
    : undefined;
  return {
    [`.claude/agents/${agent.name}.md`]: markdown(agent, claude, true),
    [`.codex/agents/${agent.name}.toml`]: toml(agent),
    [`.gemini/agents/${agent.name}.md`]: markdown(agent, gemini, false),
  };
}
