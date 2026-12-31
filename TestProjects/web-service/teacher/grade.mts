// Web service grader. The student's server runs in the student's own container, and the
// requests are made and checked here. The config's student network setting lets both share a
// network, so the server is on this container's localhost.
// Usage: node grader/grade.mts grader/input.json (Node.js 24 runs TypeScript as it is)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { submission } from '@stepladder/submission';

const BASE_URL = 'http://localhost:3000';

interface Input {
  points: number;
  paths: { output: string };
}

const input: Input = JSON.parse(readFileSync(process.argv[2], 'utf8'));

const get = (path: string) => fetch(BASE_URL + path, { signal: AbortSignal.timeout(2000) });

const server = submission.start('node server.js');

// What it prints doesn't matter, only whether it answers
let ready = false;
for (let i = 0; i < 50 && server.running && !ready; i++) {
  ready = await get('/health').then(() => true, () => false);
  if (!ready) await sleep(100);
}

const checks: [name: string, check: () => Promise<boolean>][] = [
  ['GET /health answers 200 OK', async () => (await get('/health')).status === 200],
  // Without this, a server that says 200 to everything would get full points
  ['GET /missing answers 404', async () => (await get('/missing')).status === 404],
];

let passed = 0;
const items: string[] = [];
for (const [name, check] of checks) {
  const ok = ready && (await check().catch(() => false));
  if (ok) passed += 1;
  items.push(`<li>${ok ? 'Passed' : 'Failed'}: ${name}</li>`);
}
await server.stop();

mkdirSync(dirname(input.paths.output), { recursive: true });
writeFileSync(
  input.paths.output,
  JSON.stringify({
    score: (input.points * passed) / checks.length,
    feedbackHtml: `${ready ? '' : '<p>Your server did not start on port 3000.</p>'}<ul>${items.join('')}</ul>`,
  }),
);
