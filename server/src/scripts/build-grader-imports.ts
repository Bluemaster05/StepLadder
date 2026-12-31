/**
 * Compiles the Java and .NET `submission` imports in grader-tools/src into
 * grader-tools/imports, in the approved images (needs Docker). Run it after changing their
 * source, and commit what it writes: graders use the compiled files.
 *
 *   yarn imports:build
 *   yarn imports:build --check   only say whether the committed files match the source
 */
import 'dotenv/config';
import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import type { ApprovedGraderImage } from '../grader-configs/graderImageCatalog';
import { getDocker } from '../submissions/dockerRunner';
import {
  ensurePlatformImage,
  platformImageFor,
} from '../submissions/graderImages';
import {
  compiledImportsHash,
  IMPORTS_BUILT_FROM,
  importsSourceDir,
} from '../submissions/graderTools';
import { closeBuildLock } from '../submissions/imageBuildLock';

const run = promisify(execFile);
const check = process.argv.includes('--check');
const importsDir = importsSourceDir();
const sourceDir = path.join(path.dirname(importsDir), 'src');

async function build(
  image: ApprovedGraderImage,
  language: string,
  outputs: string[],
  command: string,
) {
  const platformImage = platformImageFor(image);
  await ensurePlatformImage(getDocker(), platformImage);
  const committed = path.join(importsDir, language);
  const to = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-imports-'));
  // The container's user may not be the one running this
  await fs.chmod(to, 0o777);
  await run('docker', [
    'run',
    '--rm',
    '--network=none',
    '-e',
    'HOME=/tmp',
    '-v',
    `${path.join(sourceDir, language)}:/src:ro`,
    '-v',
    `${to}:/out`,
    platformImage.tag,
    'sh',
    '-ec',
    command,
  ]);
  await fs.mkdir(committed, { recursive: true });
  for (const name of outputs) {
    const made = await fs.readFile(path.join(to, name));
    const file = path.join(committed, name);
    if (!check) {
      await fs.writeFile(file, made);
    } else if (!made.equals(await fs.readFile(file))) {
      throw new Error(
        `${language}/${name} doesn't match its source: run "yarn imports:build"`,
      );
    }
  }
  await fs.rm(to, { recursive: true, force: true });
  console.log(`${check ? 'Checked' : 'Built'} the ${language} import`);
}

async function main() {
  await Promise.all([
    build(
      'eclipse-temurin:21-jdk-noble',
      'java',
      ['stepladder.jar'],
      `javac --release 17 -Xlint:all -Werror -d /tmp/classes /src/stepladder/*.java
      jar --create --file /tmp/stepladder.jar --no-manifest --date 2026-01-01T00:00:00Z -C /tmp/classes .
      cp /tmp/stepladder.jar /out/`,
    ),
    build(
      'mcr.microsoft.com/dotnet/sdk:10.0-noble',
      'dotnet',
      ['StepLadder.dll', 'StepLadder.xml'],
      `cp -r /src /tmp/build && cd /tmp/build
      dotnet build -c Release -o /tmp/built -warnaserror
      cp /tmp/built/StepLadder.dll /tmp/built/StepLadder.xml /out/`,
    ),
  ]);
  if (check) return;
  await fs.writeFile(
    path.join(importsDir, IMPORTS_BUILT_FROM),
    `${await compiledImportsHash()}\n`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeBuildLock());
