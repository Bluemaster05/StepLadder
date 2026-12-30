import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { deflateRawSync } from 'zlib';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { disguise, printOf, program } from '../../test-utils/similarityCorpus';
import { buildZip } from '../../test-utils/zipFixtures';
import { compareFiles, pairFiles } from './compareSubmissions';
import { extractContent, richTextToPlain } from './extractContent';
import { fingerprint } from './fingerprint';
import { Groups } from './groups';
import {
  CODE_WINNOWING,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TOTAL_BYTES,
} from './limits';
import { NO_HASH_LIMIT } from './scoreStep';
import {
  countUpTo,
  fromBytes,
  includesHash,
  sortUnique,
  toBytes,
} from './sortedHashes';
import { tokenizeCode, tokenizeText } from './tokenizer';
import { kgramHashes, winnow } from './winnowing';

const NOTHING_COMMON = {
  hashes: new Uint32Array(0),
  hashLimit: NO_HASH_LIMIT,
};
const tokensOf = (code: string, name = 'a.js') =>
  [...tokenizeCode(code, name).hashes].join(' ');

describe('tokenizeCode', () => {
  it('sees through names, values, comments and layout', () => {
    expect(
      tokensOf('let total = 0; // start\nfor (const x of items) total += x;'),
    ).toBe(
      tokensOf(
        '/* sum */ let s=5;\n\nfor (const   item of list)\n\n  s += item;',
      ),
    );
  });

  it('tells different structure apart', () => {
    expect(tokensOf('if (a) b();')).not.toBe(tokensOf('while (a) b();'));
    expect(tokensOf('a + b')).not.toBe(tokensOf('a - b'));
  });

  it('knows which languages use which comments', () => {
    expect(tokensOf('x = 1 # note\n', 'a.py')).toBe(tokensOf('x = 1', 'a.py'));
    expect(tokensOf('#include <x.h>', 'a.c')).not.toBe(tokensOf('', 'a.c'));
    expect(tokensOf('select a -- b', 'q.sql')).toBe(
      tokensOf('SELECT z', 'q.sql'),
    );
    expect(tokensOf('def f():\n  """Docs\n  more"""\n  return 1', 'a.py')).toBe(
      tokensOf('def g():\n  return 2', 'a.py'),
    );
    expect(tokensOf('<!-- a\nb --><p>', 'a.html')).toBe(
      tokensOf('<p>', 'a.html'),
    );
  });

  it('keeps line numbers through strings and comments over many lines', () => {
    const { lines } = tokenizeCode(
      'a\n/* x\n y */ b\n`one\ntwo` c\n"open\nd "\\\n" e',
      'a.js',
    );
    expect([...lines]).toEqual([1, 3, 4, 5, 6, 7, 7, 8]);
  });

  it('is not thrown off by code cut short', () => {
    for (const code of ['/* open', '`open', '"open', "'", '\\', '"a\\', '1.']) {
      expect(() => tokenizeCode(code, 'a.js')).not.toThrow();
    }
  });
});

describe('tokenizeText', () => {
  it('compares words, whatever the case, punctuation and quotes', () => {
    expect([...tokenizeText('It’s  FINE, really!').hashes]).toEqual([
      ...tokenizeText("it's fine\nreally").hashes,
    ]);
    expect([...tokenizeText('one\n\ntwo').lines]).toEqual([1, 3]);
  });

  it('splits languages written without spaces', () => {
    expect(tokenizeText('你好世界').hashes).toHaveLength(4);
    expect(tokenizeText('étudiant naïve').hashes).toHaveLength(2);
  });
});

describe('winnowing', () => {
  const tokens = Uint32Array.from({ length: 400 }, (_, i) => (i * 7919) % 97);

  it('gives the same hash for the same tokens anywhere', () => {
    const { k } = CODE_WINNOWING;
    const hashes = kgramHashes(tokens, k);
    const shifted = kgramHashes(tokens.slice(50), k);
    expect([...shifted.slice(0, 20)]).toEqual([...hashes.slice(50, 70)]);
  });

  it('always finds a shared run of w + k - 1 tokens', () => {
    const { k, w } = CODE_WINNOWING;
    const run = Uint32Array.from({ length: w + k - 1 }, (_, i) => 1000 + i * i);
    const inside = (before: number, after: number) =>
      Uint32Array.from([
        ...tokens.slice(0, before),
        ...run,
        ...tokens.slice(100, 100 + after),
      ]);
    const a = new Set(
      winnow(inside(13, 40), CODE_WINNOWING).map((f) => f.hash),
    );
    const b = winnow(inside(71, 5), CODE_WINNOWING).map((f) => f.hash);
    expect(b.some((hash) => a.has(hash))).toBe(true);
  });

  it('picks about one hash in 4.5, and none from less than k tokens', async () => {
    const { tokenCount, hashes } = await printOf(program(3, 1000));
    expect(tokenCount / hashes.length).toBeGreaterThan(3.5);
    expect(tokenCount / hashes.length).toBeLessThan(6);
    expect(winnow(tokens.slice(0, 15), CODE_WINNOWING)).toEqual([]);
    expect(winnow(tokens.slice(0, 16), CODE_WINNOWING)).toHaveLength(1);
  });
});

describe('sorted hashes', () => {
  it('sorts, counts, finds and survives storage', () => {
    const hashes = sortUnique(Uint32Array.of(5, 4294967295, 1, 5, 0));
    expect([...hashes]).toEqual([0, 1, 5, 4294967295]);
    expect(countUpTo(hashes, 4)).toBe(2);
    expect(includesHash(hashes, 5)).toBe(true);
    expect(includesHash(hashes, 6)).toBe(false);
    // At an odd place in memory, as the database driver may return it
    const stored = Buffer.concat([Buffer.from([9]), toBytes(hashes)]);
    expect([...fromBytes(stored.subarray(1))]).toEqual([...hashes]);
  });
});

describe('Groups', () => {
  it('joins through others and names a group after its lowest member', () => {
    const groups = new Groups();
    groups.join(9, 7);
    groups.join(4, 5);
    groups.join(5, 9);
    groups.join(20, 21);
    expect([4, 5, 7, 9].map((n) => groups.find(n))).toEqual([4, 4, 4, 4]);
    expect(groups.find(21)).toBe(20);
    expect(groups.find(100)).toBe(100);
    expect(groups.largestSize()).toBe(4);
    expect(new Groups().largestSize()).toBe(0);
  });
});

describe('richTextToPlain', () => {
  const doc = (content: unknown) => JSON.stringify({ type: 'doc', content });

  it('reads a document a block per line', () => {
    expect(
      richTextToPlain(
        doc([
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'One ' },
              { type: 'text', text: 'line' },
              { type: 'hardBreak' },
              { type: 'text', text: 'next' },
            ],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'item' }],
                  },
                ],
              },
            ],
          },
        ]),
      ),
    ).toBe('One line\nnext\nitem');
  });

  it('reads the code in code tabs, which is kept in attributes', () => {
    expect(
      richTextToPlain(
        doc([
          {
            type: 'codeTabs',
            attrs: { tabs: [{ code: 'let a;' }, { code: 'let b;' }, null] },
          },
          { type: 'codeTabs', attrs: {} },
        ]),
      ),
    ).toBe('let a;\nlet b;');
  });

  it('is quick on an answer made to be slow', () => {
    const started = performance.now();
    expect(richTextToPlain('<'.repeat(1_000_000))).toHaveLength(1_000_000);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('copes with old HTML answers and very deep documents', () => {
    expect(richTextToPlain('<p>Hello</p>').trim()).toBe('Hello');
    const depth = 5000;
    const nested = `${'{"type":"b","content":['.repeat(depth)}{"text":"deep"}${']}'.repeat(depth)}`;
    expect(richTextToPlain(nested)).toBe('deep');
  });
});

describe('extractContent', () => {
  let dir: string;
  let previous: string | undefined;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'similarity-'));
    previous = process.env.STORAGE_DIR;
    process.env.STORAGE_DIR = dir;
    await fs.mkdir(path.join(dir, 'submissions'));
  });
  afterAll(async () => {
    if (previous === undefined) delete process.env.STORAGE_DIR;
    else process.env.STORAGE_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });

  const store = async (name: string, data: Buffer | string) => {
    await fs.writeFile(path.join(dir, 'submissions', name), data);
    return name;
  };
  const read = async (zip: Buffer, onlyFile?: string) =>
    extractContent(
      SubmissionTypeEnum.FileUpload,
      await store('a.zip', zip),
      onlyFile,
    );

  it('reads what the student wrote and nothing else', async () => {
    const { files, isPartial } = await read(
      buildZip([
        { name: 'app/' },
        { name: 'app/src/main.py', data: 'print(1)' },
        { name: 'app/README.md', data: 'Notes' },
        { name: 'app/Makefile', data: 'all:' },
        { name: 'app/empty.py', data: '' },
        { name: 'app/photo.dat2', data: 'GIF\0binary' },
        { name: 'app/data.json', data: '{}' },
        { name: 'app/node_modules/x/index.js', data: 'x' },
        { name: 'app/.git/config', data: 'x' },
        { name: 'app/package-lock.json', data: '{}' },
        { name: 'app/jquery.min.js', data: 'x' },
        { name: '__MACOSX/app/src/._main.py', data: 'x' },
      ]),
    );
    expect(files.map((f) => [f.path, f.kind])).toEqual([
      ['app/Makefile', 'CODE'],
      ['app/README.md', 'TEXT'],
      ['app/src/main.py', 'CODE'],
    ]);
    expect(isPartial).toBe(false);
  });

  it('can read just one file', async () => {
    const zip = buildZip([
      { name: 'a.js', data: 'a' },
      { name: 'b.js', data: 'b' },
    ]);
    expect((await read(zip, 'b.js')).files.map((f) => f.path)).toEqual([
      'b.js',
    ]);
  });

  it('leaves out files over the limits and says so', async () => {
    const big = await read(
      buildZip([
        { name: 'big.js', data: 'x'.repeat(MAX_FILE_BYTES + 1) },
        { name: 'small.js', data: 'x' },
      ]),
    );
    expect(big.files.map((f) => f.path)).toEqual(['small.js']);
    expect(big.isPartial).toBe(true);

    const many = await read(
      buildZip(
        Array.from({ length: MAX_FILES + 5 }, (_, i) => ({
          name: `${i}.js`,
          data: 'x',
        })),
      ),
    );
    expect(many.files).toHaveLength(MAX_FILES);
    expect(many.isPartial).toBe(true);

    const long = await read(
      buildZip(
        Array.from({ length: 8 }, (_, i) => ({
          name: `${i}.js`,
          data: 'x'.repeat(MAX_FILE_BYTES),
        })),
      ),
    );
    expect(long.files).toHaveLength(MAX_TOTAL_BYTES / MAX_FILE_BYTES);
  });

  it('stops unpacking a zip bomb that lies about its size', async () => {
    // 200 MB of zeros in a file the directory says is 10 bytes
    const packed = deflateRawSync(Buffer.alloc(200 * 1024 * 1024, 'a'));
    const zip = buildZip([{ name: 'bomb.js', data: 'x'.repeat(10) }]);
    const local = zip.subarray(0, 30 + 7);
    const central = Buffer.from(zip.subarray(30 + 7 + 10, zip.length - 22));
    const end = Buffer.from(zip.subarray(zip.length - 22));
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    end.writeUInt32LE(37 + packed.length, 16);
    const { files, isPartial } = await read(
      Buffer.concat([local, packed, central, end]),
    );
    expect(files).toEqual([]);
    expect(isPartial).toBe(true);
  });

  it('refuses damaged zips', async () => {
    const zip = buildZip([{ name: 'a.js', data: 'hello' }]);
    for (const damaged of [
      Buffer.from('not a zip'),
      Buffer.alloc(0),
      // Cut short: the directory points past the start
      zip.subarray(10),
    ]) {
      await expect(read(damaged)).rejects.toThrow();
    }
  });

  it('compares zips without text by what is in them', async () => {
    const image = { name: 'one/a.png', data: 'PNG\0' };
    const first = await read(buildZip([image]));
    const second = await read(
      buildZip([{ name: 'two/' }, { ...image, name: 'two/b.png' }]),
    );
    expect(first.binarySha256).toBe(second.binarySha256);
    expect((await fingerprint(first)).kind).toBe('BINARY');
    expect((await read(buildZip([]))).binarySha256).toBeNull();
  });

  it('reads single files, and only hashes the ones that are not text', async () => {
    const file = async (name: string, data: Buffer | string) =>
      extractContent(SubmissionTypeEnum.File, await store(name, data));
    const notes = await file(
      '1_2_3__notes.txt',
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('hi')]),
    );
    expect(notes.files).toEqual([
      { path: 'notes.txt', kind: 'TEXT', text: 'hi' },
    ]);
    const utf16 = await file(
      '1_2_3__w.txt',
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('hi', 'utf16le')]),
    );
    expect(utf16.files[0].text).toBe('hi');
    const pdf = await file('1_2_3__a.pdf', '%PDF');
    expect(pdf.files).toEqual([]);
    expect(pdf.binarySha256).not.toBeNull();
    const zipped = await file(
      '1_2_3__a.zip',
      buildZip([{ name: 'a.py', data: 'x' }]),
    );
    expect(zipped.files[0].path).toBe('a.py');
  });

  it('says when an upload is gone, and nothing for steps without one', async () => {
    await expect(
      extractContent(SubmissionTypeEnum.FileUpload, 'nope.zip'),
    ).rejects.toThrow();
    expect((await extractContent(SubmissionTypeEnum.None, 'x')).files).toEqual(
      [],
    );
    expect(
      (await extractContent(SubmissionTypeEnum.PlainText, '  ')).files,
    ).toEqual([]);
  });
});

describe('comparing two submissions', () => {
  it('pairs files by what is in them, not by name', async () => {
    const [one, two] = [program(1, 80), program(2, 80)];
    const a = await printOf({
      'x.js': one,
      'y.js': two,
      'z.js': program(3, 80),
    });
    const b = await printOf({ 'two.js': disguise(two, 1), 'one.js': one });
    const pairs = await pairFiles(a, b, new Uint32Array(0));
    expect(pairs.map((p) => [p.fileA, p.fileB, p.isIdentical])).toEqual(
      expect.arrayContaining([
        ['x.js', 'one.js', true],
        ['y.js', 'two.js', false],
      ]),
    );
    expect(pairs).toHaveLength(2);
  });

  it('marks the same lines on both sides, in any order', async () => {
    const [first, second] = [program(1, 40), program(2, 40)];
    const file = (text: string) => ({
      path: 'a.js',
      kind: 'CODE' as const,
      text,
    });
    const { a, b } = await compareFiles(
      file(`${first}\n${second}`),
      file(`${second}\n${program(9, 20)}\n${first}`),
      NOTHING_COMMON,
    );
    const linesOf = (ranges: typeof a) =>
      ranges.reduce((sum, r) => sum + r.end - r.start + 1, 0);
    const shared = (first + second).trimEnd().split('\n').length;
    expect(linesOf(a)).toBeGreaterThan(shared * 0.9);
    expect(linesOf(b)).toBeGreaterThan(shared * 0.9);
    expect(linesOf(b)).toBeLessThan(shared * 1.15);
    expect(new Set(a.map((r) => r.block)).size).toBeGreaterThanOrEqual(2);
  });

  it('stays quick on a match with a huge gap in it', async () => {
    const [start, end] = ['a(1); b(2); c(3);', 'd(4); e(5); f(6);'];
    const file = (text: string) => ({
      path: 'a.js',
      kind: 'CODE' as const,
      text,
    });
    const gap = '\n'.repeat(400_000);
    const once = start + gap + end;
    const started = performance.now();
    await compareFiles(
      file(once),
      file(Array(200).fill(`${start}\n${end}`).join('\n')),
      NOTHING_COMMON,
    );
    const { a } = await compareFiles(file(once), file(once), NOTHING_COMMON);
    // Both ends are marked, and the emptiness between them isn't
    expect(a.map((r) => [r.start, r.end])).toEqual([
      [1, 1],
      [400_001, 400_001],
    ]);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('stays quick on a file that repeats itself', async () => {
    const file = {
      path: 'a.js',
      kind: 'CODE' as const,
      text: 'add(1);\n'.repeat(60_000),
    };
    const started = performance.now();
    const { a } = await compareFiles(file, file, NOTHING_COMMON);
    expect(a).toEqual([{ start: 1, end: 60_000, block: 0, isCommon: false }]);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
