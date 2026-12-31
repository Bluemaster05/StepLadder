import { promises as fs } from 'fs';
import * as path from 'path';
import type { PlatformSettings } from '../grader-configs/entities/platform-settings.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  GRADER_IMAGE_CATALOG,
} from '../grader-configs/graderConfigDefaults';
import {
  SANDBOX_EXEC_MAX_SECONDS,
  SANDBOX_IDLE_MINUTES,
  SANDBOX_MAX_MINUTES,
} from '../labs/enums/sandboxSession.enum';

/**
 * Guides for coding agents, kept as markdown in server/agent-docs (relative to the working
 * directory, like seed-data). Served as MCP resources, by the get_grading_guide tool, and
 * at /api/agent-docs/<name>. Facts that change (images, limits) are added from the code
 * when read, so the guides can't drift from the platform.
 */

export const AGENT_DOCS = [
  { name: 'overview', title: 'Overview and workflow' },
  { name: 'submission', title: 'Running student code safely' },
  { name: 'pipeline', title: 'What happens in a run' },
  { name: 'config', title: 'Grader config settings' },
  { name: 'debugging', title: 'Debugging a grader' },
] as const;

export type AgentDocName = (typeof AGENT_DOCS)[number]['name'];

export function isAgentDocName(value: string): value is AgentDocName {
  return AGENT_DOCS.some((doc) => doc.name === value);
}

function docsDir(): string {
  return path.resolve(process.env.AGENT_DOCS_DIR ?? 'agent-docs');
}

const cache = new Map<AgentDocName, string>();

async function readDoc(name: AgentDocName): Promise<string> {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  const text = await fs.readFile(path.join(docsDir(), `${name}.md`), 'utf8');
  cache.set(name, text);
  return text;
}

/** The platform's current images and limits, as markdown. */
export function liveFacts(
  settings: Pick<
    PlatformSettings,
    | 'maxGraderTimeoutSeconds'
    | 'maxGraderMemoryMb'
    | 'maxUploadMb'
    | 'maxBuildSeconds'
  >,
): string {
  const images = GRADER_IMAGE_CATALOG.map(
    (entry) =>
      `| \`${entry.image}\` | ${entry.environment} | ${entry.included.join(', ')} |`,
  );
  const defaults = Object.entries(BUILT_IN_GRADER_CONFIG)
    .filter(([key]) => key !== 'name' && key !== 'description')
    .map(([key, value]) => `| \`${key}\` | \`${JSON.stringify(value)}\` |`);
  return [
    '## This platform, now',
    '',
    `- Time limit: at most ${settings.maxGraderTimeoutSeconds} s. Memory: at most ${settings.maxGraderMemoryMb} MB.`,
    `- Uploads (grader zip, samples): at most ${settings.maxUploadMb} MB. Image builds: at most ${settings.maxBuildSeconds} s.`,
    `- Shells end after ${SANDBOX_IDLE_MINUTES} minutes without use, ${SANDBOX_MAX_MINUTES} minutes in all. One shell_exec command: at most ${SANDBOX_EXEC_MAX_SECONDS} s.`,
    '',
    '### Approved images',
    '',
    '| Image | Environment | Includes |',
    '| --- | --- | --- |',
    ...images,
    '',
    '### Default config (a new lab starts from this unless it copies a saved config)',
    '',
    '| Setting | Default |',
    '| --- | --- |',
    ...defaults,
    '',
  ].join('\n');
}

/** A guide's markdown; the config guide ends with the platform's current facts. */
export async function agentDoc(
  name: AgentDocName,
  settings: Parameters<typeof liveFacts>[0],
): Promise<string> {
  const text = await readDoc(name);
  if (name !== 'config') return text;
  return `${text.trimEnd()}\n\n${liveFacts(settings)}`;
}

/** An index in the llms.txt style: what each guide is and where to read it. */
export function llmsTxt(baseUrl: string): string {
  return [
    '# StepLadder autograder guides',
    '',
    '> How StepLadder runs graders, and how a coding agent can build and test one in the grading playground over MCP.',
    '',
    '## Guides',
    '',
    ...AGENT_DOCS.map(
      (doc) => `- [${doc.title}](${baseUrl}/api/agent-docs/${doc.name}.md)`,
    ),
    '',
    '## MCP server',
    '',
    `- ${baseUrl}/api/mcp (Streamable HTTP). Send "Authorization: Bearer <access token>"; teachers make tokens under Agent access in StepLadder.`,
    '',
  ].join('\n');
}
