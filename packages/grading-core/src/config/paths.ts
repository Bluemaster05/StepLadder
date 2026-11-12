// The checks a config's paths must pass, wherever it is saved or loaded.

const SAFE_PATH = /^[A-Za-z0-9._\-/]+$/;
export const MAX_PATH_LENGTH = 200;

export interface GraderConfigPaths {
  inputFilePath: string;
  outputFilePath: string;
  reportFilePath?: string | null;
  studentDir: string;
  graderDir: string;
  textAnswerFileName: string;
  workingDir: string;
}

/** Normalize a workspace-relative path: no leading "./", no trailing or doubled slashes. */
export function normalizeWorkspacePath(value: string): string {
  const parts = value
    .trim()
    .split('/')
    .filter((part) => part !== '' && part !== '.');
  return parts.length === 0 ? '.' : parts.join('/');
}

function isInside(child: string, parent: string): boolean {
  return child === parent || child.startsWith(`${parent}/`);
}

function checkPath(
  label: string,
  raw: string,
  errors: string[],
  { allowRoot }: { allowRoot: boolean },
): string {
  const value = raw.trim();
  if (value === '') {
    errors.push(`${label} is required`);
    return value;
  }
  if (value.length > MAX_PATH_LENGTH) {
    errors.push(`${label} must be at most ${MAX_PATH_LENGTH} characters`);
  }
  if (value.startsWith('/') || value.includes('\\')) {
    errors.push(
      `${label} must be a relative path inside the workspace (use forward slashes, no leading /)`,
    );
  }
  if (!SAFE_PATH.test(value)) {
    errors.push(
      `${label} may only contain letters, numbers, ".", "_", "-" and "/"`,
    );
  }
  const normalized = normalizeWorkspacePath(value);
  if (normalized.split('/').includes('..')) {
    errors.push(`${label} can't use ".." to leave the workspace`);
  }
  if (!allowRoot && normalized === '.') {
    errors.push(`${label} can't be the workspace root`);
  }
  return normalized;
}

/**
 * Checks a config's paths. The files the app and grader use to talk must stay out of the
 * student's folder: otherwise a student could ship their own results file in their zip.
 */
export function validateGraderConfigPaths(paths: GraderConfigPaths): string[] {
  const errors: string[] = [];
  const studentDir = checkPath('Student folder', paths.studentDir, errors, {
    allowRoot: false,
  });
  const graderDir = checkPath('Grader folder', paths.graderDir, errors, {
    allowRoot: false,
  });
  const input = checkPath('Input file', paths.inputFilePath, errors, {
    allowRoot: false,
  });
  const output = checkPath('Output file', paths.outputFilePath, errors, {
    allowRoot: false,
  });
  checkPath('Working directory', paths.workingDir, errors, { allowRoot: true });
  const report = paths.reportFilePath?.trim()
    ? checkPath('Report file', paths.reportFilePath, errors, {
        allowRoot: false,
      })
    : null;

  if (!/^[A-Za-z0-9._-]+$/.test(paths.textAnswerFileName.trim())) {
    errors.push(
      'Text answer file name must be a plain file name (letters, numbers, ".", "_", "-")',
    );
  }

  if (isInside(studentDir, graderDir) || isInside(graderDir, studentDir)) {
    errors.push(
      "The student folder and grader folder can't be the same or inside each other",
    );
  }
  for (const [label, file] of [
    ['Input file', input],
    ['Output file', output],
    ['Report file', report],
  ] as const) {
    if (file && isInside(file, studentDir)) {
      errors.push(
        `${label} can't be inside the student folder, or a student could supply it in their submission`,
      );
    }
  }
  if (output === input) {
    errors.push("The input and output files can't be the same file");
  }
  if (report && (report === input || report === output)) {
    errors.push("The report file can't be the input or output file");
  }
  return errors;
}
