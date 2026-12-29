import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DATA_CLASSES } from '@aetherion/execution';
import { parse } from 'yaml';
import { z } from 'zod';

import { parseAgent } from '../agents/adapters.ts';

const slug = z.string().regex(/^[a-z][a-z0-9-]{1,40}$/);
const agentSchema = z
  .strictObject({
    slug,
    name: z.string().min(1).max(60),
    department: z.enum([
      'executive',
      'management',
      'engineering',
      'research',
      'personal-operations',
    ]),
    // Paperclip's fixed role list; it only affects labels, and `ceo` marks the root.
    paperclip_role: z.enum([
      ...['ceo', 'cto', 'cfo', 'security', 'engineer'],
      ...['pm', 'qa', 'devops', 'researcher', 'general'],
    ] as const),
    reports_to: slug.nullable(),
    runtime: z.enum(['local', 'claude', 'codex', 'gemini']),
    access: z.enum(['read-only', 'write']).optional(),
    stage: z.enum(['pilot', 'planned']),
    source: z.enum(['role', 'build-prompt', 'proposed']),
    instructions: z.string().min(20).max(2_000).optional(),
  })
  .refine((agent) => (agent.source === 'role') !== (agent.instructions !== undefined), {
    message: 'use either source: role or inline instructions',
  })
  .refine((agent) => (agent.runtime === 'local') === (agent.access === undefined), {
    message: 'coding agents need access; local agents have no workspace',
  });
export type OrgAgent = z.infer<typeof agentSchema>;

const companySchema = z
  .strictObject({
    slug,
    name: z.string().min(1).max(60),
    description: z.string().min(1).max(200),
    data_classes: z.array(z.enum(DATA_CLASSES)).min(1),
    agents: z.array(agentSchema).min(1),
  })
  .superRefine((company, context) => {
    const problem = (message: string) => context.addIssue({ code: 'custom', message });
    const bySlug = new Map(company.agents.map((agent) => [agent.slug, agent]));
    if (bySlug.size !== company.agents.length) problem('duplicate agent slug');
    if (company.agents.filter(({ reports_to }) => reports_to === null).length !== 1)
      problem('exactly one agent reports to nobody');
    for (const agent of company.agents) {
      // Paperclip finds an existing agent by its name; a mismatch would import a duplicate.
      if (agent.name.toLowerCase().replaceAll(' ', '-') !== agent.slug)
        problem(`${agent.slug}: name must match the slug`);
      const seen = new Set<string>();
      for (let at: OrgAgent | undefined = agent; at?.reports_to; at = bySlug.get(at.reports_to)) {
        if (seen.has(at.slug)) {
          problem(`${agent.slug}: reporting line is a loop`);
          break;
        }
        seen.add(at.slug);
        if (!bySlug.has(at.reports_to)) problem(`${at.slug}: unknown manager ${at.reports_to}`);
      }
    }
    // Agents can read their whole company, so a cloud agent sees every task in it. `internal` data
    // needs approval before it leaves this machine, and `private` never does.
    if (company.data_classes.some((data) => data === 'internal' || data === 'private'))
      for (const agent of company.agents)
        if (agent.runtime !== 'local')
          problem(`${agent.slug}: cloud runtime beside data that must stay on this machine`);
  });
export type OrgCompany = z.infer<typeof companySchema>;

export const organizationSchema = z.strictObject({ companies: z.array(companySchema).min(1) });

export function loadOrganization(root: string): OrgCompany[] {
  const path = join(root, 'config/organization/organization.yaml');
  return organizationSchema.parse(parse(readFileSync(path, 'utf8'))).companies;
}

export function instructionsFor(root: string, agent: OrgAgent): string {
  if (agent.instructions !== undefined) return agent.instructions;
  const file = `${agent.slug}.md`;
  const path = join(root, '.agents/agents', file);
  if (!existsSync(path)) throw new Error(`${agent.slug}: no canonical role in .agents/agents`);
  return parseAgent(file, readFileSync(path, 'utf8')).body;
}
