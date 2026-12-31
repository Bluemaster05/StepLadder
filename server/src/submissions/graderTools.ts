import { createHash } from 'crypto';
import { promises as fs, readFileSync } from 'fs';
import * as path from 'path';

/**
 * What a grader has to work with the student's container, kept as source files in
 * server/grader-tools (relative to the working directory, like agent-docs):
 *
 * - callers/: the programs `submission call` runs in the student container.
 * - imports/: the `submission` import for each grader language.
 */
function toolsDir(): string {
  return path.resolve(process.env.GRADER_TOOLS_DIR ?? 'grader-tools');
}

const CALLER_FILES = [
  'build.py',
  'caller.py',
  'caller.mjs',
  'StepladderCaller.java',
  'StepladderCaller.cs',
  'tokens.h',
  'caller.c',
  'caller.cpp',
  'caller.go',
] as const;

let callers: Record<string, string> | undefined;

/** The callers' source, by file name. */
export function callerSources(): Record<string, string> {
  callers ??= Object.fromEntries(
    CALLER_FILES.map((name) => [
      name,
      readFileSync(path.join(toolsDir(), 'callers', name), 'utf8').replace(
        /\r\n/g,
        '\n',
      ),
    ]),
  );
  return callers;
}

/** Where the imports are in the grader container, and in a grader image while it's built. */
export const CONTAINER_IMPORTS_DIR = '/opt/stepladder/imports';
/** Node.js looks here for a package imported from any folder. */
export const CONTAINER_JAVASCRIPT_IMPORT =
  '/node_modules/@stepladder/submission';
/** The JavaScript package's folder, inside the imports folder. */
export const JAVASCRIPT_IMPORT = 'javascript';

/** Makes each language look in CONTAINER_IMPORTS_DIR, with nothing for the grader to set. */
export const IMPORTS_ENV: Readonly<Record<string, string>> = {
  PYTHONPATH: `${CONTAINER_IMPORTS_DIR}/python`,
  CLASSPATH: `.:${CONTAINER_IMPORTS_DIR}/java/stepladder.jar`,
  CPATH: `${CONTAINER_IMPORTS_DIR}/c`,
  CustomAfterMicrosoftCommonTargets: `${CONTAINER_IMPORTS_DIR}/dotnet/StepLadder.targets`,
};

let imports: Promise<Map<string, Buffer>> | undefined;

async function readImports(): Promise<Map<string, Buffer>> {
  const root = path.join(toolsDir(), 'imports');
  const found = new Map<string, Buffer>();
  const entries = await fs.readdir(root, {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of entries) {
    // Left by running the Python import in place
    if (!entry.isFile() || entry.name.endsWith('.pyc')) continue;
    const file = path.join(entry.parentPath, entry.name);
    found.set(path.relative(root, file), await fs.readFile(file));
  }
  return found;
}

/** Copy the imports to a new folder, readable by the grader user. */
export async function writeImports(to: string): Promise<void> {
  imports ??= readImports();
  const made = new Set<string>();
  // Modes are set separately, since the umask applies to a new file's
  const makeFolder = async (folder: string) => {
    if (made.has(folder)) return;
    made.add(folder);
    if (folder !== to) await makeFolder(path.dirname(folder));
    await fs.mkdir(folder, { recursive: true });
    await fs.chmod(folder, 0o755);
  };
  for (const [name, content] of await imports) {
    const file = path.join(to, name);
    await makeFolder(path.dirname(file));
    await fs.writeFile(file, content);
    await fs.chmod(file, 0o644);
  }
}

/** The file in imports/ that says which source its compiled parts were built from. */
export const IMPORTS_BUILT_FROM = 'built-from.txt';

/** Changes when the source of a compiled import (Java, .NET) does. */
export async function compiledImportsHash(): Promise<string> {
  const hash = createHash('sha256');
  for (const name of [
    'java/stepladder/Submission.java',
    'dotnet/StepLadder.csproj',
    'dotnet/Submission.cs',
  ]) {
    const text = await fs.readFile(path.join(toolsDir(), 'src', name), 'utf8');
    hash.update(text.replace(/\r\n/g, '\n'));
  }
  return hash.digest('hex');
}

/** The folder in this checkout that `yarn imports:build` writes to. */
export function importsSourceDir(): string {
  return path.join(toolsDir(), 'imports');
}
