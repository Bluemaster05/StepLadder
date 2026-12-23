/**
 * Writes public/llms.txt, the index of the coding agent guides, before `next dev` and
 * `next build`. The guides are in server/agent-docs and the API serves them; this lists them
 * where agents look first, the site root. Keep the wording in step with llmsTxt in
 * server/src/agent-access/agentDocs.ts.
 *
 * Links start with SITE_URL if set, otherwise NEXT_PUBLIC_API_URL.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const clientDir = path.resolve(import.meta.dirname, '..');
const guidesDir = path.resolve(clientDir, '..', 'server', 'agent-docs');
const isDev = process.argv.includes('--dev');

// Next's own loader, so the script sees the same .env files as the build. It is a dependency
// of next, not of this project, so it is resolved from there.
const requireFromClient = createRequire(import.meta.url);
const requireFromNext = createRequire(requireFromClient.resolve('next/package.json'));
requireFromNext('@next/env').loadEnvConfig(clientDir, isDev, { info() {}, error: console.error });

function publicUrl() {
  // Same default as baseUrl.ts
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  const url = process.env.SITE_URL?.trim() || apiUrl.trim() || (isDev ? 'http://localhost:4000' : '');
  if (!/^https?:\/\//.test(url)) {
    console.error(
      'llms.txt needs full links. Set SITE_URL to the public address of the site, ' +
        'e.g. SITE_URL=https://labs.example.edu (NEXT_PUBLIC_API_URL is empty or not a full URL).',
    );
    process.exit(1);
  }
  return url.replace(/\/+$/, '');
}

/** Name and first heading of each guide, with the overview first. */
function readGuides() {
  return readdirSync(guidesDir)
    .filter((file) => file.endsWith('.md'))
    .sort((a, b) => Number(b === 'overview.md') - Number(a === 'overview.md') || a.localeCompare(b))
    .map((file) => {
      const text = readFileSync(path.join(guidesDir, file), 'utf8');
      return { file, title: text.match(/^# (.+)$/m)?.[1].trim() ?? path.basename(file, '.md') };
    });
}

const base = publicUrl();
const lines = [
  '# StepLadder autograder guides',
  '',
  '> How StepLadder runs graders, and how a coding agent can build and test one in the grading playground over MCP.',
  '',
  '## Guides',
  '',
  ...readGuides().map(({ file, title }) => `- [${title}](${base}/api/agent-docs/${file})`),
  '',
  '## MCP server',
  '',
  `- ${base}/api/mcp (Streamable HTTP). Send "Authorization: Bearer <access token>"; teachers make tokens under Agent access in StepLadder.`,
  '',
];
writeFileSync(path.join(clientDir, 'public', 'llms.txt'), lines.join('\n'));
console.log(`Wrote public/llms.txt with links to ${base}`);
