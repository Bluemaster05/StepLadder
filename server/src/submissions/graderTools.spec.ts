import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  callerSources,
  compiledImportsHash,
  CONTAINER_IMPORTS_DIR,
  IMPORTS_BUILT_FROM,
  IMPORTS_ENV,
  importsSourceDir,
  JAVASCRIPT_IMPORT,
  writeImports,
} from './graderTools';

describe('writeImports', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'imports-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('copies everything the environment points at, and a JavaScript package', async () => {
    const to = path.join(dir, 'imports');
    await writeImports(to);
    const paths = Object.values(IMPORTS_ENV)
      .flatMap((value) => value.split(':'))
      .filter((value) => value !== '.');
    expect(paths).toHaveLength(4);
    for (const inContainer of paths) {
      const relative = path.posix.relative(CONTAINER_IMPORTS_DIR, inContainer);
      await expect(fs.stat(path.join(to, relative))).resolves.toBeTruthy();
    }
    const manifest = JSON.parse(
      await fs.readFile(
        path.join(to, JAVASCRIPT_IMPORT, 'package.json'),
        'utf8',
      ),
    ) as { name: string; main: string; types: string };
    expect(manifest.name).toBe('@stepladder/submission');
    for (const file of [manifest.main, manifest.types]) {
      await expect(
        fs.stat(path.join(to, JAVASCRIPT_IMPORT, file)),
      ).resolves.toBeTruthy();
    }
  });

  it('can write to a folder that is already there', async () => {
    await writeImports(dir);
    await writeImports(dir);
    expect(await fs.readdir(path.join(dir, 'c', 'stepladder'))).toEqual([
      'submission.h',
      'submission.hpp',
    ]);
  });

  it.skipIf(process.platform === 'win32')(
    'lets the grader user read them whatever the umask is',
    async () => {
      const before = process.umask(0o077);
      try {
        await writeImports(path.join(dir, 'imports'));
      } finally {
        process.umask(before);
      }
      const mode = async (name: string) =>
        (await fs.stat(path.join(dir, 'imports', name))).mode & 0o777;
      expect(await mode('.')).toBe(0o755);
      expect(await mode('python/stepladder')).toBe(0o755);
      expect(await mode('java/stepladder.jar')).toBe(0o644);
    },
  );
});

describe('the compiled imports', () => {
  it('were built from the current source', async () => {
    const built = await fs.readFile(
      path.join(importsSourceDir(), IMPORTS_BUILT_FROM),
      'utf8',
    );
    // Fix by running "yarn imports:build" (needs Docker), then commit grader-tools/imports/
    expect(built.trim()).toBe(await compiledImportsHash());
  });
});

describe('callerSources', () => {
  it('has no Windows line endings, which would break them in a container', () => {
    const text = JSON.stringify(callerSources());
    expect(text.length).toBeGreaterThan(1000);
    expect(text).not.toContain('\\r\\n');
  });
});
