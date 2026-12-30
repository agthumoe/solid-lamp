// Runtime-native subagent files are generated from `.agents/agents/*.md` (#141). Antigravity
// reads that directory itself; Claude Code, Codex and Gemini CLI need their own formats.
import { parse } from 'yaml';
import { z } from 'zod';

const frontmatter = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().min(20).max(400),
});
export type Agent = z.infer<typeof frontmatter> & { body: string; skills: string[] };

export function parseAgent(file: string, text: string): Agent {
  const match = /^---\n([\s\S]*?)\n---\n\n([\s\S]+)$/.exec(text);
  if (match?.[1] === undefined || match[2] === undefined)
    throw new Error(`${file}: missing frontmatter or body`);
  const meta = frontmatter.parse(parse(match[1]));
  if (`${meta.name}.md` !== file) throw new Error(`${file}: name must match the file name`);
  const skills = Array.from(
    match[2].matchAll(/\.agents\/skills\/([a-z0-9-]+)\/SKILL\.md(?=[\s`)]|\.(?:\s|$)|$)/g),
    (m) => m[1] ?? '',
  );
  if (skills.length !== match[2].split('.agents/skills/').length - 1)
    throw new Error(file + ': malformed skill reference');
  if (!skills.length) throw new Error(file + ': missing project skill');
  return { ...meta, skills, body: match[2].trimEnd() };
}

const note = (name: string) =>
  `Generated from .agents/agents/${name}.md by pnpm agents:sync. Do not edit.`;

function markdown(agent: Agent, tools: readonly string[] | undefined, inline: boolean): string {
  const list =
    tools &&
    (inline
      ? `tools: ${tools.join(', ')}`
      : `tools:\n${tools.map((tool) => `  - ${tool}`).join('\n')}`);
  const head = [
    `name: ${agent.name}`,
    `description: ${JSON.stringify(agent.description)}`,
    list,
    inline ? 'skills: [' + agent.skills.join(', ') + ']' : undefined,
  ];
  return `---\n${head.filter(Boolean).join('\n')}\n---\n\n<!-- ${note(agent.name)} -->\n\n${agent.body}\n`;
}

function toml(agent: Agent, readOnly: boolean): string {
  // A TOML literal string has no escapes, so it only has to be free of its own delimiter.
  if (agent.body.includes("'''")) throw new Error(`${agent.name}: body contains '''`);
  const access = readOnly
    ? '\n\nThis role is read-only: do not create, edit or delete files, or change Git or GitHub state.'
    : '';
  return `# ${note(agent.name)}\nname = ${JSON.stringify(agent.name)}\ndescription = ${JSON.stringify(agent.description)}\ndeveloper_instructions = '''\n${agent.body}${access}\n'''\n`;
}

/** Relative path → content for every generated adapter of one agent. */
export function renderAdapters(agent: Agent): Record<string, string> {
  const readOnly = agent.name !== 'implementer';
  const shell = agent.name === 'verifier';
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
    [`.codex/agents/${agent.name}.toml`]: toml(agent, readOnly),
    [`.gemini/agents/${agent.name}.md`]: markdown(agent, gemini, false),
  };
}
