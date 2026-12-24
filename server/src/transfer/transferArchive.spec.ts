import { mkdtempSync, promises as fs, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { buffer } from 'stream/consumers';
import { gzipSync } from 'zlib';
import { pack } from 'tar-stream';
import { parseManifest, readArchive, writeArchive } from './transferArchive';
import {
  MANIFEST_NAME,
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
} from './transferFormat';

const LIMITS = { maxFileBytes: 1000, maxTotalBytes: 1500 };
const GRADER = Buffer.from('a grader zip');

const lab = (graderFile: string | null) => ({
  name: 'Loops',
  settings: {
    image: 'node:22',
    networkAccess: 'NONE',
    timeoutSeconds: 60,
    memoryMb: 256,
    inputFilePath: 'teachers/in.json',
    outputFilePath: 'out/out.json',
    studentDir: 'student',
    graderDir: 'teachers',
    textAnswerFileName: 'answer.txt',
    command: 'bash teachers/run.sh',
    workingDir: '.',
    unwrapSingleFolder: true,
  },
  totalPoints: 10,
  graderFile,
  samples: [],
});

const manifest = (changes: object = {}) => ({
  format: TRANSFER_FORMAT,
  version: TRANSFER_VERSION,
  exportedAt: '2026-12-24T00:00:00.000Z',
  configs: [],
  courses: [],
  labs: [lab('files/0')],
  ...changes,
});

const json = (value: object) => Buffer.from(JSON.stringify(value));

describe('Export files', () => {
  let folder: string;
  let out: string;

  beforeEach(async () => {
    folder = mkdtempSync(path.join(tmpdir(), 'transfer-'));
    out = path.join(folder, 'out');
    await fs.mkdir(out);
  });

  afterEach(() => fs.rm(folder, { recursive: true, force: true }));

  const save = (content: Buffer) => {
    const file = path.join(folder, 'export.stepladder');
    writeFileSync(file, content);
    return file;
  };

  /** An export with these entries, however wrong they are. */
  const archive = async (entries: [name: string, content: Buffer][]) => {
    const tar = pack();
    for (const [name, content] of entries) tar.entry({ name }, content);
    tar.finalize();
    return gzipSync(await buffer(tar));
  };

  const read = (content: Buffer, limits = LIMITS) =>
    readArchive(save(content), out, limits);

  it('reads back what it wrote', async () => {
    const source = path.join(folder, 'grader.zip');
    writeFileSync(source, GRADER);
    const written = await buffer(
      writeArchive(json(manifest()), [
        { name: 'files/0', path: source, size: GRADER.length },
      ]),
    );
    const result = await read(written);
    expect(result.manifest.labs[0].name).toBe('Loops');
    const file = result.files.get('files/0');
    expect(await fs.readFile(file?.path ?? '')).toEqual(GRADER);
  });

  it('errors the download when a stored file is gone or changed size', async () => {
    const source = path.join(folder, 'grader.zip');
    const file = { name: 'files/0', path: source, size: 999 };
    await expect(
      buffer(writeArchive(json(manifest()), [file])),
    ).rejects.toThrow();
    writeFileSync(source, GRADER);
    await expect(
      buffer(writeArchive(json(manifest()), [file])),
    ).rejects.toThrow();
  });

  it('refuses a file that is cut short, and one that was never an export', async () => {
    const whole = await archive([
      [MANIFEST_NAME, json(manifest())],
      ['files/0', GRADER],
    ]);
    await expect(read(whole.subarray(0, whole.length - 20))).rejects.toThrow(
      /corrupted|not a valid StepLadder export/,
    );
    await expect(read(Buffer.from('PK not a gzip'))).rejects.toThrow(
      'not a valid StepLadder export',
    );
    await expect(read(Buffer.alloc(0))).rejects.toThrow(
      'not a valid StepLadder export',
    );
    await expect(read(await archive([['readme.txt', GRADER]]))).rejects.toThrow(
      'not a valid StepLadder export',
    );
  });

  it('refuses files the manifest does not mention, repeats, and missing ones', async () => {
    const head: [string, Buffer] = [MANIFEST_NAME, json(manifest())];
    for (const entries of [
      [head],
      [head, ['../../escape', GRADER]],
      [head, ['files/0', GRADER], ['files/1', GRADER]],
      [head, ['files/0', GRADER], ['files/0', GRADER]],
    ] as [string, Buffer][][]) {
      await expect(read(await archive(entries))).rejects.toThrow('corrupted');
      await fs.rm(out, { recursive: true });
      await fs.mkdir(out);
    }
    expect(await fs.readdir(folder)).not.toContain('escape');
  });

  it('stops at the size limits, before writing the file that passes them', async () => {
    const big = Buffer.alloc(1200);
    await expect(
      read(
        await archive([
          [MANIFEST_NAME, json(manifest())],
          ['files/0', big],
        ]),
      ),
    ).rejects.toThrow('file size limit');
    const two = manifest({ labs: [lab('files/0'), lab('files/1')] });
    await expect(
      read(
        await archive([
          [MANIFEST_NAME, json(two)],
          ['files/0', Buffer.alloc(900)],
          ['files/1', Buffer.alloc(900)],
        ]),
      ),
    ).rejects.toThrow('total import size limit');
    expect(await fs.readdir(out)).toEqual(['0']);
  });

  it('explains what is wrong with a manifest', async () => {
    const parse = (value: object) => parseManifest(JSON.stringify(value));
    await expect(parse(manifest({ version: 99 }))).rejects.toThrow(
      'newer version',
    );
    await expect(parse({ hello: 1 })).rejects.toThrow(
      'not a valid StepLadder export',
    );
    await expect(
      parse(manifest({ labs: [{ ...lab(null), sourceConfig: 0 }] })),
    ).rejects.toThrow('corrupted');
    // The same stored file can't be moved to two places
    await expect(
      parse(manifest({ labs: [lab('files/0'), lab('files/0')] })),
    ).rejects.toThrow('corrupted');
    await expect(
      parse(manifest({ labs: [{ ...lab(null), name: '', extra: 1 }] })),
    ).rejects.toMatchObject({
      response: {
        message: expect.arrayContaining([
          'labs[0]: property extra should not exist',
          expect.stringMatching(/^labs\[0\]: name must be longer/),
        ]) as string[],
      },
    });
  });
});
