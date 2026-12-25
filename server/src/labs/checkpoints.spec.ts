import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';
import { pack } from 'tar-stream';
import {
  diffCheckpointFile,
  diffTrees,
  readCheckpointFile,
  readCheckpointTree,
} from './checkpoints';

type Entry =
  | { name: string; type: 'directory' }
  | { name: string; type: 'file'; body: string | Buffer }
  | { name: string; type: 'symlink'; linkname: string };

/** A .tar.gz like `tar -C /workspace -czf - .` writes. */
async function makeTarGz(file: string, entries: Entry[]): Promise<void> {
  const p = pack();
  const chunks: Buffer[] = [];
  p.on('data', (c: unknown) => {
    if (Buffer.isBuffer(c)) chunks.push(c);
  });
  const done = new Promise<void>((resolve) => p.on('end', () => resolve()));
  for (const e of entries) {
    if (e.type === 'file') p.entry({ name: e.name, mode: 0o644 }, e.body);
    else if (e.type === 'symlink')
      p.entry({ name: e.name, type: 'symlink', linkname: e.linkname });
    else p.entry({ name: e.name, type: 'directory', mode: 0o755 });
  }
  p.finalize();
  await done;
  await fs.writeFile(file, gzipSync(Buffer.concat(chunks)));
}

describe('checkpoints', () => {
  let dir: string;
  let before: string;
  let after: string;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'checkpoints-'));
    before = path.join(dir, 'before.tar.gz');
    after = path.join(dir, 'after.tar.gz');
    await makeTarGz(before, [
      { name: './', type: 'directory' },
      { name: './student/', type: 'directory' },
      { name: './student/main.py', type: 'file', body: 'print(1)\n' },
      { name: './teachers/run.sh', type: 'file', body: 'echo hi\n' },
      { name: './teachers/old.txt', type: 'file', body: 'gone soon' },
      { name: './bin.dat', type: 'file', body: Buffer.from([1, 0, 2]) },
    ]);
    await makeTarGz(after, [
      { name: './', type: 'directory' },
      { name: './student/', type: 'directory' },
      { name: './student/main.py', type: 'file', body: 'print(2)\n' },
      { name: './teachers/run.sh', type: 'file', body: 'echo hi\n' },
      { name: './out/out.json', type: 'file', body: '{"score":1}' },
      { name: './latest', type: 'symlink', linkname: 'out/out.json' },
      { name: './bin.dat', type: 'file', body: Buffer.from([1, 0, 2]) },
    ]);
  });

  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('lists every entry by its workspace path, without the root', async () => {
    const tree = await readCheckpointTree(before);
    expect(tree.incomplete).toBe(false);
    expect(tree.entries.map((e) => [e.path, e.type])).toEqual([
      ['bin.dat', 'file'],
      ['student', 'dir'],
      ['student/main.py', 'file'],
      ['teachers/old.txt', 'file'],
      ['teachers/run.sh', 'file'],
    ]);
    const main = tree.entries.find((e) => e.path === 'student/main.py');
    expect(main?.size).toBe(9);
    expect(typeof main?.hash).toBe('string');
  });

  it('records where a symlink points', async () => {
    const tree = await readCheckpointTree(after);
    expect(tree.entries.find((e) => e.path === 'latest')).toMatchObject({
      type: 'link',
      linkTarget: 'out/out.json',
    });
  });

  it('says a cut-off checkpoint is incomplete but keeps what it read', async () => {
    const whole = await fs.readFile(before);
    const cut = path.join(dir, 'cut.tar.gz');
    await fs.writeFile(cut, whole.subarray(0, Math.floor(whole.length / 2)));
    const tree = await readCheckpointTree(cut);
    expect(tree.incomplete).toBe(true);
  });

  it('reads one text file', async () => {
    expect(await readCheckpointFile(before, 'student/main.py')).toEqual({
      path: 'student/main.py',
      size: 9,
      truncated: false,
      binary: false,
      content: 'print(1)\n',
    });
  });

  it('accepts a leading ./ and gives no text for a binary file', async () => {
    expect(await readCheckpointFile(before, './bin.dat')).toMatchObject({
      binary: true,
      content: null,
    });
  });

  it('cuts a long file off at the limit', async () => {
    const file = await readCheckpointFile(before, 'student/main.py', 5);
    expect(file).toMatchObject({ content: 'print', truncated: true, size: 9 });
  });

  it('gives null for a missing file or a directory', async () => {
    expect(await readCheckpointFile(before, 'nope.txt')).toBeNull();
    expect(await readCheckpointFile(before, 'student')).toBeNull();
  });

  it('lists what was added, removed and changed', async () => {
    const [a, b] = await Promise.all([
      readCheckpointTree(before),
      readCheckpointTree(after),
    ]);
    expect(diffTrees(a.entries, b.entries)).toEqual([
      { path: 'latest', type: 'link', change: 'added' },
      { path: 'out/out.json', type: 'file', change: 'added' },
      { path: 'student/main.py', type: 'file', change: 'changed' },
      { path: 'teachers/old.txt', type: 'file', change: 'removed' },
    ]);
  });

  it('diffs one file between checkpoints', async () => {
    const diff = await diffCheckpointFile(before, after, 'student/main.py', {
      from: 'before',
      to: 'after',
    });
    expect(diff.reason).toBeNull();
    expect(diff.patch).toContain('-print(1)');
    expect(diff.patch).toContain('+print(2)');
  });

  it('treats a missing side as empty and refuses binary files', async () => {
    const added = await diffCheckpointFile(before, after, 'out/out.json', {
      from: 'before',
      to: 'after',
    });
    expect(added.patch).toContain('+{"score":1}');
    const binary = await diffCheckpointFile(before, after, 'bin.dat', {
      from: 'before',
      to: 'after',
    });
    expect(binary).toMatchObject({ patch: null, reason: 'Binary file' });
  });

  it('gives up on big files with nothing in common', async () => {
    const numbers = (prefix: string) =>
      Array.from({ length: 50_000 }, (_, i) => `${prefix}${i}`).join('\n');
    const [from, to] = [`${before}-big`, `${after}-big`];
    await makeTarGz(from, [{ name: 'a', type: 'file', body: numbers('x') }]);
    await makeTarGz(to, [{ name: 'a', type: 'file', body: numbers('y') }]);
    await expect(
      diffCheckpointFile(from, to, 'a', { from: 'before', to: 'after' }),
    ).resolves.toMatchObject({
      patch: null,
      reason: 'Too many differences to compare',
    });
  });
});
