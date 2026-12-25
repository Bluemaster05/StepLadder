import {
  classOf,
  disguise,
  essay,
  printOf,
  program,
} from '../../test-utils/similarityCorpus';
import { SimilarityMatchTypeEnum } from '../enums/similarityMatchType.enum';
import { SimilarityWarningEnum } from '../enums/similarityWarning.enum';
import { DISGUISED, HONEST, STARTER } from './__fixtures__/todoApi';
import { scorePair } from './compareSubmissions';
import { MAX_FINGERPRINTS, MAX_MATCHES_PER_STUDENT } from './limits';
import {
  boilerplateCutoff,
  NO_HASH_LIMIT,
  scoreStep,
  type StudentWork,
} from './scoreStep';

const DEFAULTS = { boilerplatePercent: 30, thresholdPercent: 70 };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const idsOf = (pairs: { solutionA: number; solutionB: number }[]) =>
  pairs.map((p) => [p.solutionA, p.solutionB]);

describe('scoreStep', () => {
  it('has nothing to say about an empty or one-student step', async () => {
    expect((await scoreStep([], DEFAULTS)).pairs).toEqual([]);
    const one = await classOf([program(1, 100)]);
    expect((await scoreStep(one, DEFAULTS)).pairs).toEqual([]);
  });

  it('tells a disguised copy from independent solutions to the same task', async () => {
    const work = await classOf(
      [...HONEST, DISGUISED].map((own) => STARTER + own),
    );
    const { pairs } = await scoreStep(work, DEFAULTS);
    expect(idsOf(pairs)).toEqual([[1, 9]]);
    expect(pairs[0].score).toBeGreaterThanOrEqual(85);
  });

  it('keeps independent solutions far below the threshold', async () => {
    const prints = await Promise.all(HONEST.map((text) => printOf(text)));
    const nothing = { hashes: new Uint32Array(0), hashLimit: NO_HASH_LIMIT };
    for (const [i, a] of prints.entries()) {
      for (const b of prints.slice(i + 1)) {
        expect(scorePair(a, b, nothing).score).toBeLessThan(40);
      }
    }
  });

  it('finds a pair in a class of six, where two are a third of the class', async () => {
    const starter = program(99, 200);
    const work = await classOf(
      [1, 1, 2, 3, 4, 5].map((seed) => starter + program(seed, 80)),
    );
    expect(idsOf((await scoreStep(work, DEFAULTS)).pairs)).toEqual([[1, 2]]);
  });

  it('flags code copied into a much longer program', async () => {
    const copied = program(1, 100);
    const work = await classOf([copied, program(2, 300) + copied]);
    const [pair] = (await scoreStep(work, DEFAULTS)).pairs;
    expect(pair.score).toBeGreaterThan(90);
    expect(pair.overlap).toBeLessThan(60);
  });

  it('ignores a few lines in common', async () => {
    const line =
      'for (let i = 0; i < items.length; i++) { sum += items[i]; }\n';
    const work = await classOf([line, line, line]);
    expect((await scoreStep(work, DEFAULTS)).pairs).toEqual([]);
  });

  it('flags one identical file among otherwise different ones', async () => {
    const shared = program(50, 60);
    const work = await classOf([
      { 'a/index.js': program(1, 400), 'a/parser.js': shared },
      { 'b/index.js': program(2, 400), 'b/lib/p.js': shared },
      { 'index.js': program(3, 400) },
    ]);
    const { pairs } = await scoreStep(work, DEFAULTS);
    expect(pairs).toEqual([
      expect.objectContaining({
        solutionA: 1,
        solutionB: 2,
        matchType: SimilarityMatchTypeEnum.IDENTICAL_FILE,
      }),
    ]);
    expect(pairs[0].score).toBeLessThan(70);
  });

  it('ignores a starter file two students left as it was', async () => {
    const starter = program(50, 80);
    const work = await classOf([
      { 'main.js': program(1, 200), 'util.js': starter },
      { 'main.js': program(2, 200), 'util.js': starter },
      ...range(10).map((i) => ({
        'main.js': program(i + 3, 200),
        // Finished, so the file differs, but the starter code is still in it
        'util.js': `${starter}\n${program(i + 100, 30)}`,
      })),
    ]);
    expect((await scoreStep(work, DEFAULTS)).pairs).toEqual([]);
  });

  it('counts work that was taken for starter code', async () => {
    const work = await classOf(
      range(20).map((i) => program(i < 9 ? 1 : i, 80)),
    );
    const scores = await scoreStep(work, DEFAULTS);
    expect(scores.pairs).toEqual([]);
    expect(scores.mostlySharedCount).toBe(9);
    // Turning the filter up brings them back
    const all = await scoreStep(work, { ...DEFAULTS, boilerplatePercent: 50 });
    expect(all.pairs.length).toBeGreaterThanOrEqual(8);
    expect(all.mostlySharedCount).toBe(0);
  });

  it('matches binary uploads only when they are the same', async () => {
    const binary = (solutionId: number, contentSha256: string | null) => ({
      solutionId,
      kind: 'BINARY' as const,
      contentSha256,
      tokenCount: 0,
      files: [],
      hashes: new Uint32Array(0),
      isSampled: false,
    });
    const { pairs } = await scoreStep(
      [
        binary(5, 'x'),
        binary(3, 'x'),
        binary(4, 'y'),
        binary(6, null),
        binary(7, null),
      ],
      DEFAULTS,
    );
    expect(pairs).toEqual([
      expect.objectContaining({
        solutionA: 3,
        solutionB: 5,
        score: 100,
        matchType: SimilarityMatchTypeEnum.EXACT_MATCH,
      }),
    ]);
  });

  it('raises the threshold when most of the class is over it', async () => {
    // Everyone is 60-90% alike in a chain: each shares most of their work with the next
    const parts = range(40).map((i) => program(i + 1, 40));
    const work = await classOf(
      range(20).map((i) => parts.slice(i, i + 5).join('\n')),
    );
    const scores = await scoreStep(work, { ...DEFAULTS, thresholdPercent: 60 });
    expect(scores.warning).toBe(SimilarityWarningEnum.THRESHOLD_RAISED);
    expect(scores.appliedThreshold).toBeGreaterThan(60);
    // The same class without anyone to chain through isn't touched
    const calm = await scoreStep(work, { ...DEFAULTS, thresholdPercent: 95 });
    expect(calm.warning).toBeNull();
  });

  it('gives up on a class that all handed in the same with the filter off', async () => {
    const [one] = await classOf([program(1, 100)]);
    const scores = await scoreStep(
      range(30).map((i) => ({ ...one, solutionId: i + 1 })),
      { ...DEFAULTS, boilerplatePercent: 100 },
    );
    expect(scores.pairs).toEqual([]);
    expect(scores.warning).toBe(SimilarityWarningEnum.TOO_SIMILAR);
  });

  it('stores matches in proportion to the class, however big a ring is', async () => {
    const rings = await classOf(range(4).map((i) => program(i + 1, 100)));
    const work = range(200).map((i) => ({
      ...rings[i % 4],
      solutionId: i + 1,
    }));
    const { pairs } = await scoreStep(work, DEFAULTS);
    expect(pairs.length).toBeGreaterThan(190);
    expect(pairs.length).toBeLessThanOrEqual(200 * MAX_MATCHES_PER_STUDENT);
  });

  it('still finds copies among submissions too long to keep whole', async () => {
    const long = program(1, 14_000);
    const work = await classOf([
      long,
      disguise(long, 3),
      program(2, 14_000),
      // A short one copied from the long one has all its fingerprints
      long.slice(0, 20_000),
    ]);
    expect(work.map((w) => w.isSampled)).toEqual([true, true, true, false]);
    expect(work[0].hashes.length).toBeLessThanOrEqual(MAX_FINGERPRINTS);
    const { pairs } = await scoreStep(work, DEFAULTS);
    expect(idsOf(pairs)).toEqual(
      expect.arrayContaining([
        [1, 2],
        [1, 4],
      ]),
    );
    expect(pairs.some((p) => p.solutionA === 3 || p.solutionB === 3)).toBe(
      false,
    );
    // The sample is scaled back up to about the real length
    const pair = pairs.find((p) => p.solutionA === 1 && p.solutionB === 2)!;
    expect(pair.matchedTokens).toBeGreaterThan(work[0].tokenCount * 0.8);
  });

  it('works out the same score for a pair as for the whole step', async () => {
    const starter = program(99, 100);
    const texts = [1, 1, 2, 3, 4, 5, 6, 7].map(
      (seed, i) => starter + program(seed, 60) + program(200 + i, 10),
    );
    const work: StudentWork[] = await classOf(texts);
    const scores = await scoreStep(work, DEFAULTS);
    expect(idsOf(scores.pairs)).toEqual([[1, 2]]);
    const alone = scorePair(await printOf(texts[0]), await printOf(texts[1]), {
      hashes: scores.boilerplate,
      hashLimit: scores.hashLimit,
    });
    expect(alone).toEqual({
      score: scores.pairs[0].score,
      overlap: scores.pairs[0].overlap,
    });
  });

  it('compares prose by its words', async () => {
    const original = essay(1, 200);
    const work = await classOf(
      [
        original,
        `My own introduction goes here first. ${original.toUpperCase()}`,
        essay(2, 200),
      ],
      'TEXT',
    );
    const { pairs } = await scoreStep(work, DEFAULTS);
    expect(pairs).toEqual([
      expect.objectContaining({
        solutionA: 1,
        solutionB: 2,
        matchType: SimilarityMatchTypeEnum.TEXT_SIMILARITY,
      }),
    ]);
  });

  it('never takes three students or fewer for the whole class', () => {
    expect(boilerplateCutoff(5, 30)).toBe(3);
    expect(boilerplateCutoff(200, 30)).toBe(60);
    expect(boilerplateCutoff(200, 100)).toBe(200);
  });
});
