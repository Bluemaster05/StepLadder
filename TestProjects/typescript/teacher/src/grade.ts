// TypeScript grader. The step's build command (`npm ci && npm run build`) installs
// TypeScript and compiles this file to dist/ once, when the grader image is built. Each run
// transpiles the student's textStats.ts with that compiler, so no network is needed.
// Usage: node grader/dist/grade.js grader/input.json
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as ts from 'typescript';
import { TESTS, type StudentModule } from './tests';

interface GraderInput {
  points: number;
  paths: { student: string; output: string };
}

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) as GraderInput;
const studentFile = path.join(input.paths.student, 'textStats.ts');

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

/** Type errors in the student's file, reported as feedback (they don't cost points). */
function typeErrors(file: string): string[] {
  const program = ts.createProgram([file], { strict: true, noEmit: true, target: ts.ScriptTarget.ES2020 });
  return ts.getPreEmitDiagnostics(program).map((d) => {
    const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (!d.file || d.start === undefined) return message;
    const { line } = d.file.getLineAndCharacterOfPosition(d.start);
    return `line ${line + 1}: ${message}`;
  });
}

function main(): void {
  if (!fs.existsSync(studentFile)) {
    writeResult(0, 1, '<p>No <code>textStats.ts</code> was found in your submission.</p>');
    return;
  }

  const source = fs.readFileSync(studentFile, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    reportDiagnostics: true,
  });
  if (compiled.diagnostics && compiled.diagnostics.length > 0) {
    const errors = compiled.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    writeResult(0, 1, `<p>textStats.ts has syntax errors:</p><pre>${escapeHtml(errors.join('\n'))}</pre>`);
    return;
  }

  // HOME is /tmp in the grading container, the only writable place besides the workspace
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'student-'));
  const outFile = path.join(outDir, 'textStats.js');
  fs.writeFileSync(outFile, compiled.outputText);

  let student: StudentModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    student = require(outFile) as StudentModule;
  } catch (err) {
    writeResult(0, 1, `<p>textStats.ts could not be loaded: ${escapeHtml(String(err))}</p>`);
    return;
  }

  const results = TESTS.map((test) => {
    try {
      test.run(student);
      return { name: test.name, passed: true, error: '' };
    } catch (err) {
      return { name: test.name, passed: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ` (${r.error})` : ''}`);

  const earned = results.filter((r) => r.passed).length;
  const items = results
    .map((r) => `<li>${r.passed ? 'Passed' : 'Failed'}: ${escapeHtml(r.name)}${r.error ? ` (${escapeHtml(r.error)})` : ''}</li>`)
    .join('');
  const warnings = typeErrors(studentFile);
  const typeNote =
    warnings.length > 0
      ? `<p>Type errors (not graded, but worth fixing):</p><pre>${escapeHtml(warnings.join('\n'))}</pre>`
      : '';
  writeResult(earned, results.length, `<p>${earned} of ${results.length} tests passed.</p><ul>${items}</ul>${typeNote}`);
}

main();
