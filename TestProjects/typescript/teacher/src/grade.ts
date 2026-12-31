// TypeScript grader. The step's build command (`npm ci && npm run build`) compiles this file to
// dist/ once, when the grader image is built. The student's textStats.ts runs in the student's
// own container: Node.js 24 runs TypeScript as it is.
// Usage: node grader/dist/grade.js grader/input.json
import * as fs from 'fs';
import * as path from 'path';
import { submission } from '@stepladder/submission';
import { TESTS } from './tests';

interface GraderInput {
  points: number;
  paths: { output: string };
}

const STUDENT_FILE = 'textStats.ts';
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) as GraderInput;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function writeResult(earned: number, possible: number, feedbackHtml: string): void {
  fs.mkdirSync(path.dirname(input.paths.output), { recursive: true });
  fs.writeFileSync(
    input.paths.output,
    JSON.stringify({ score: Math.round((input.points * earned) / possible), feedbackHtml }, null, 2),
  );
}

/**
 * Type errors in the student's file, as feedback (they don't cost points). The compiler reads
 * the student's files, so it runs in their container too; the setup command installed it.
 */
function typeErrors(): string {
  const checked = submission.run(['tsc', '--noEmit', '--strict', '--target', 'es2022', STUDENT_FILE], {
    timeout: 60,
  });
  return checked.exitCode === 0 ? '' : checked.stdout.trim();
}

function main(): void {
  if (submission.run(['test', '-f', STUDENT_FILE]).exitCode !== 0) {
    writeResult(0, 1, `<p>No <code>${STUDENT_FILE}</code> was found in your submission.</p>`);
    return;
  }

  const results = TESTS.map((test) => {
    const problems = test.calls.flatMap(({ name, args, expected }) => {
      const actual = submission.call(STUDENT_FILE, name, ...args);
      if (actual === expected) return [];
      const got = typeof actual === 'object' && actual !== null ? String(actual) : JSON.stringify(actual);
      return [`expected ${JSON.stringify(expected)}, got ${got}`];
    });
    return { name: test.name, passed: problems.length === 0, error: problems.join('; ') };
  });
  for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ` (${r.error})` : ''}`);

  const earned = results.filter((r) => r.passed).length;
  const items = results
    .map((r) => `<li>${r.passed ? 'Passed' : 'Failed'}: ${escapeHtml(r.name)}${r.error ? ` (${escapeHtml(r.error)})` : ''}</li>`)
    .join('');
  const warnings = typeErrors();
  const typeNote = warnings
    ? `<p>Type errors (not graded, but worth fixing):</p><pre>${escapeHtml(warnings)}</pre>`
    : '';
  writeResult(earned, results.length, `<p>${earned} of ${results.length} tests passed.</p><ul>${items}</ul>${typeNote}`);
}

main();
