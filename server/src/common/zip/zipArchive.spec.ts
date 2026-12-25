import { UnprocessableEntityException } from '@nestjs/common';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openPromise } from 'yauzl';
import { buildZip } from '../../test-utils/zipFixtures';
import {
  MAX_ZIP_ENTRIES,
  readZipFile,
  readZipTree,
  replaceZipFile,
  zipEntryPath,
} from './zipArchive';

const MB = 1024 * 1024;

describe('zipArchive', () => {
  let dir: string;
  let zipPath: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zip-archive-'));
    zipPath = path.join(dir, 'in.zip');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const save = (zip: Uint8Array) => fs.writeFile(zipPath, zip);
  const paths = async () =>
    (await readZipTree(zipPath)).entries.map((entry) => entry.path);

  describe('zipEntryPath', () => {
    it.each([
      ['src/index.ts', 'src/index.ts'],
      ['src/', 'src'],
      ['./src//index.ts', 'src/index.ts'],
      ['../../etc/passwd', 'etc/passwd'],
      ['/etc/passwd', 'etc/passwd'],
      ['a.txt\0.png', 'a.txt'],
      ['..', ''],
    ])('%j becomes %j', (name, expected) => {
      expect(zipEntryPath(name)).toBe(expected);
    });
  });

  describe('readZipTree', () => {
    it('lists files and folders with their sizes', async () => {
      await save(
        buildZip([
          { name: 'src/' },
          { name: 'src/index.ts', data: 'hello' },
          { name: 'README.md', data: '# Hi' },
        ]),
      );
      const tree = await readZipTree(zipPath);
      expect(tree.incomplete).toBe(false);
      expect(tree.entries).toEqual(
        expect.arrayContaining([
          { path: 'src', type: 'dir', size: 0 },
          { path: 'src/index.ts', type: 'file', size: 5 },
          { path: 'README.md', type: 'file', size: 4 },
        ]),
      );
      expect(tree.entries).toHaveLength(3);
    });

    it('lists an empty zip', async () => {
      await save(buildZip([]));
      expect(await readZipTree(zipPath)).toEqual({
        entries: [],
        incomplete: false,
      });
    });

    it('shows paths that try to escape as they would be unpacked', async () => {
      await save(buildZip([{ name: '../../../etc/passwd', data: 'x' }]));
      expect(await paths()).toEqual(['etc/passwd']);
    });

    it('leaves out paths too long or deep for the browser, and says so', async () => {
      await save(
        buildZip([
          { name: 'a/'.repeat(5000) + 'deep.txt', data: 'x' },
          { name: 'a/'.repeat(100) + 'deep.txt', data: 'x' },
          { name: 'ok.txt', data: 'x' },
        ]),
      );
      expect(await readZipTree(zipPath)).toEqual({
        entries: [{ path: 'ok.txt', type: 'file', size: 1 }],
        incomplete: true,
      });
    });

    it('stops at the entry limit and says so', async () => {
      await save(
        buildZip(
          Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, i) => ({
            name: `f${i}`,
          })),
        ),
      );
      const tree = await readZipTree(zipPath);
      expect(tree.entries).toHaveLength(MAX_ZIP_ENTRIES);
      expect(tree.incomplete).toBe(true);
    }, 30_000);

    it('says so when the zip holds more files than it counts', async () => {
      const zip = buildZip([
        { name: 'shown.txt', data: 'x' },
        { name: 'hidden.txt', data: 'x' },
      ]);
      zip.writeUInt16LE(1, zip.length - 22 + 8);
      zip.writeUInt16LE(1, zip.length - 22 + 10);
      await save(zip);
      const tree = await readZipTree(zipPath);
      expect(tree.entries.map((e) => e.path)).toEqual(['shown.txt']);
      expect(tree.incomplete).toBe(true);
    });

    it.each([
      ['not a zip', Buffer.from('plain text, not a zip at all')],
      ['an empty file', Buffer.alloc(0)],
      ['a cut-off zip', buildZip([{ name: 'a', data: 'x' }]).subarray(0, 40)],
    ])('refuses %s', async (_, bytes) => {
      await save(bytes);
      await expect(readZipTree(zipPath)).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('refuses a zip whose file list is damaged', async () => {
      const zip = buildZip([{ name: 'a', data: 'x' }]);
      zip.writeUInt32LE(3, zip.length - 22 + 16);
      await save(zip);
      await expect(readZipTree(zipPath)).rejects.toThrow(
        UnprocessableEntityException,
      );
    });
  });

  describe('readZipFile', () => {
    it('reads a compressed text file', async () => {
      const text = 'console.log("héllo")\r\n'.repeat(50);
      await save(zipSync({ 'src/a.js': strToU8(text) }));
      expect(await readZipFile(zipPath, 'src/a.js')).toEqual({
        path: 'src/a.js',
        size: Buffer.byteLength(text),
        truncated: false,
        binary: false,
        editable: true,
        content: text,
      });
    });

    it('returns null for a missing file, a folder and a path outside the zip', async () => {
      await save(buildZip([{ name: 'src/' }, { name: 'src/a', data: 'x' }]));
      expect(await readZipFile(zipPath, 'nope')).toBeNull();
      expect(await readZipFile(zipPath, 'src')).toBeNull();
      expect(await readZipFile(zipPath, '../../in.zip')).toBeNull();
    });

    it('reads the last of two files with the same path, as unpacking does', async () => {
      await save(
        buildZip([
          { name: 'a.txt', data: 'decoy' },
          { name: './a.txt', data: 'real' },
        ]),
      );
      expect(await paths()).toEqual(['a.txt']);
      expect((await readZipFile(zipPath, 'a.txt'))?.content).toBe('real');
    });

    it('decompresses no more than it shows of a zip bomb', async () => {
      const size = 200 * MB;
      await save(zipSync({ bomb: new Uint8Array(size).fill(65) }));
      const before = process.memoryUsage().arrayBuffers;
      const file = await readZipFile(zipPath, 'bomb');
      expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(50 * MB);
      expect(file).toMatchObject({ size, truncated: true, editable: false });
      expect(file?.content).toHaveLength(MB);
    }, 30_000);

    it('refuses a file that unpacks to more than it claims', async () => {
      const zip = Buffer.from(zipSync({ a: strToU8('x'.repeat(5000)) }));
      const central = zip.readUInt32LE(zip.length - 22 + 16);
      zip.writeUInt32LE(10, central + 24);
      await save(zip);
      await expect(readZipFile(zipPath, 'a')).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('refuses damaged data', async () => {
      const zip = Buffer.from(zipSync({ a: strToU8('hello '.repeat(500)) }));
      zip.fill(0xff, 31, 40);
      await save(zip);
      await expect(readZipFile(zipPath, 'a')).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('refuses a password protected file', async () => {
      const zip = buildZip([{ name: 'a', data: 'x'.repeat(20) }]);
      const central = zip.readUInt32LE(zip.length - 22 + 16);
      zip.writeUInt16LE(1, central + 8);
      zip.writeUInt32LE(8, central + 24);
      await save(zip);
      await expect(readZipFile(zipPath, 'a')).rejects.toThrow(
        'This file is password protected.',
      );
    });

    it('has no text for a binary file', async () => {
      await save(zipSync({ 'a.png': new Uint8Array([137, 80, 0, 1]) }));
      expect(await readZipFile(zipPath, 'a.png')).toMatchObject({
        binary: true,
        editable: false,
        content: null,
      });
    });

    it('does not offer to edit text that is not UTF-8', async () => {
      await save(zipSync({ 'latin1.txt': new Uint8Array([99, 97, 102, 233]) }));
      expect(await readZipFile(zipPath, 'latin1.txt')).toMatchObject({
        binary: false,
        editable: false,
      });
    });
  });

  describe('replaceZipFile', () => {
    let out: string;
    beforeEach(() => {
      out = path.join(dir, 'out.zip');
    });

    const attributes = async (file: string) => {
      const zip = await openPromise(file, { lazyEntries: true });
      const found: Record<string, number> = {};
      for await (const entry of zip.eachEntry()) {
        found[entry.fileName] = entry.externalFileAttributes;
      }
      return found;
    };

    it('changes one file and keeps the rest, with permissions', async () => {
      const executable = (0o100755 << 16) >>> 0;
      await save(
        zipSync({
          'run.sh': [strToU8('echo old'), { os: 3, attrs: executable }],
          'tests/a.py': strToU8('assert True\n'.repeat(100)),
          'stored.bin': [new Uint8Array([0, 1, 2]), { level: 0 }],
          'empty.txt': new Uint8Array(),
        }),
      );
      const changed = await replaceZipFile(
        zipPath,
        out,
        'run.sh',
        Buffer.from('echo new ✓'),
      );
      expect(changed).toBe(true);

      const before = unzipSync(await fs.readFile(zipPath));
      const after = unzipSync(await fs.readFile(out));
      expect(strFromU8(after['run.sh'])).toBe('echo new ✓');
      expect({ ...after, 'run.sh': null }).toEqual({
        ...before,
        'run.sh': null,
      });
      expect(await attributes(out)).toEqual(await attributes(zipPath));
      expect((await attributes(out))['run.sh']).toBe(executable);
    });

    it('can be edited again, and can empty a file', async () => {
      await save(buildZip([{ name: 'a', data: 'one' }, { name: 'b' }]));
      await replaceZipFile(zipPath, out, 'a', Buffer.from('two'));
      await replaceZipFile(out, zipPath, 'a', Buffer.alloc(0));
      expect((await readZipFile(zipPath, 'a'))?.content).toBe('');
      expect(await paths()).toEqual(['a', 'b']);
    });

    it('writes nothing when the file is not there', async () => {
      await save(buildZip([{ name: 'a', data: 'x' }]));
      expect(await replaceZipFile(zipPath, out, 'b', Buffer.from('y'))).toBe(
        false,
      );
      await expect(fs.access(out)).rejects.toThrow();
    });

    it('refuses a zip whose entries share data, which would grow when copied', async () => {
      const zip = buildZip([
        { name: 'a', data: 'x'.repeat(1000) },
        { name: 'b', data: 'x'.repeat(1000) },
        { name: 'c', data: '' },
      ]);
      const central = zip.readUInt32LE(zip.length - 22 + 16);
      // c points at a's data
      const c = central + 2 * 47;
      zip.writeUInt32LE(3000, c + 20);
      zip.writeUInt32LE(3000, c + 24);
      zip.writeUInt32LE(0, c + 42);
      await save(zip);
      await expect(
        replaceZipFile(zipPath, out, 'a', Buffer.from('y')),
      ).rejects.toThrow('cannot be edited in the browser');
    });
  });
});
