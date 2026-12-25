import { classOf, disguise, program } from '../../test-utils/similarityCorpus';
import {
  DEFAULT_BOILERPLATE_PERCENT,
  DEFAULT_THRESHOLD_PERCENT,
} from './limits';
import { NO_HASH_LIMIT, scoreStep, type StudentWork } from './scoreStep';

/**
 * Times a scan's comparison for classes and uploads far bigger than real ones. Takes minutes,
 * so it only runs when asked for:
 *
 *   SIMILARITY_BENCH=1 yarn test:run src/similarity/engine/scale.bench.spec.ts
 */
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const rows: Record<string, string | number>[] = [];

async function measureScan(
  scenario: string,
  make: () => Promise<StudentWork[]>,
  boilerplatePercent = DEFAULT_BOILERPLATE_PERCENT,
) {
  const started = performance.now();
  const work = await make();
  const printed = performance.now();

  // How long anything else in the process had to wait
  let longestWait = 0;
  let last = performance.now();
  let isRunning = true;
  const beat = () => {
    const now = performance.now();
    longestWait = Math.max(longestWait, now - last);
    last = now;
    if (isRunning) setImmediate(beat);
  };
  setImmediate(beat);
  const before = process.memoryUsage().rss;
  const scoringStarted = performance.now();
  const scores = await scoreStep(work, {
    boilerplatePercent,
    thresholdPercent: DEFAULT_THRESHOLD_PERCENT,
  });
  const scored = performance.now();
  isRunning = false;

  rows.push({
    scenario,
    students: work.length,
    'tokens each': Math.round(
      work.reduce((sum, item) => sum + item.tokenCount, 0) / work.length,
    ),
    'print each ms': Number(((printed - started) / work.length).toFixed(1)),
    'score ms': Math.round(scored - scoringStarted),
    'longest wait ms': Math.round(longestWait),
    'memory MB': Math.round((process.memoryUsage().rss - before) / 1e6),
    pairs: scores.pairs.length,
    threshold: scores.appliedThreshold,
    warning: scores.warning ?? '',
    sampled: scores.hashLimit < NO_HASH_LIMIT ? 'yes' : '',
  });
  return scores;
}

describe.runIf(process.env.SIMILARITY_BENCH)('similarity at scale', () => {
  afterAll(() => console.table(rows));

  it.each([30, 200, 1000, 3000])(
    '%i different programs',
    async (n) => {
      const { pairs } = await measureScan('all different, 150 lines', () =>
        classOf(range(n).map((i) => program(i + 1, 150))),
      );
      expect(pairs).toEqual([]);
    },
    600_000,
  );

  it.each([6, 30, 200, 1000])(
    '%i students on one starter, one of them a copy',
    async (n) => {
      const starter = program(9_999_999, 300);
      const { pairs } = await measureScan(
        '300 lines of starter + 100 own',
        () =>
          classOf([
            ...range(n - 1).map((i) => starter + program(i + 1, 100)),
            disguise(starter + program(1, 100), 5),
          ]),
      );
      expect(pairs).toEqual([
        expect.objectContaining({ solutionA: 1, solutionB: n }),
      ]);
    },
    600_000,
  );

  it.each([30, 200])(
    '%i very large programs',
    async (n) => {
      const { pairs } = await measureScan('all different, 8000 lines', () =>
        classOf(range(n).map((i) => program(i + 1, 8000))),
      );
      expect(pairs).toEqual([]);
    },
    600_000,
  );

  it('a very large starter with little of their own', async () => {
    const starter = program(9_999_999, 8000);
    const { pairs } = await measureScan('8000 lines of starter + 300 own', () =>
      classOf([
        ...range(199).map((i) => starter + program(i + 1, 300)),
        disguise(starter + program(1, 300), 5),
      ]),
    );
    expect(pairs).toEqual([
      expect.objectContaining({ solutionA: 1, solutionB: 200 }),
    ]);
  }, 600_000);

  it.each([30, 200, 1000, 3000])(
    '%i identical programs',
    async (n) => {
      const [work] = await classOf([program(1, 2000)]);
      const everyone = range(n).map((i) => ({ ...work, solutionId: i + 1 }));
      await measureScan('all the same', () => Promise.resolve(everyone));
      await measureScan(
        'all the same, starter filter off',
        () => Promise.resolve(everyone),
        100,
      );
    },
    600_000,
  );

  it('four rings of 250 students with large programs', async () => {
    const { pairs } = await measureScan('4 rings, 4000 lines', async () => {
      const rings = await classOf([1, 2, 3, 4].map((i) => program(i, 4000)));
      return range(1000).map((i) => ({ ...rings[i % 4], solutionId: i + 1 }));
    });
    expect(pairs.length).toBeLessThanOrEqual(10_000);
  }, 600_000);
});
