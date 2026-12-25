import {
  fingerprint,
  type SubmissionFingerprintData,
} from '../similarity/engine/fingerprint';
import type { StudentWork } from '../similarity/engine/scoreStep';

/** Small deterministic PRNG (mulberry32), so a failing test fails every time. */
export function randomFrom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (max: number) => Math.floor(next() * max);
  return {
    next,
    int,
    pick: <T>(items: readonly T[]): T => items[int(items.length)],
  };
}
type Random = ReturnType<typeof randomFrom>;

const NAMES =
  'total count index value result items list node left right user order price name score map key data file row column start end size limit'.split(
    ' ',
  );
const WORDS =
  'the student wrote about how memory works when a program asks for more space and why the system may refuse it because other processes need room too so careful design matters for speed safety and cost over many years of use in schools banks games and phones where people expect answers fast even under load'.split(
    ' ',
  );

function expression(random: Random, depth: number): string {
  const name = random.pick(NAMES);
  if (depth === 0) {
    return random.pick([name, String(random.int(100)), `'${name}'`]);
  }
  const a = expression(random, depth - 1);
  const b = expression(random, random.int(depth));
  return random.pick([
    `${a} + ${b}`,
    `${name}(${a}, ${b})`,
    `${name}.${random.pick(NAMES)}(${a})`,
    `(${a} * ${b})`,
    `${name}[${a}]`,
    `[${a}, ${b}]`,
    `${a} === ${b}`,
    `!${name}(${b})`,
  ]);
}

function statement(random: Random, indent: string, depth: number): string {
  const name = random.pick(NAMES);
  const value = () => expression(random, 1 + random.int(2));
  const inner = () => block(random, `${indent}  `, depth - 1);
  const kinds = [
    () => `${indent}const ${name} = ${value()};`,
    () => `${indent}${name} = ${value()};`,
    () => `${indent}${name}.push(${value()});`,
    () => `${indent}return ${value()};`,
    () => `${indent}${name} += ${value()};`,
  ];
  if (depth > 0) {
    kinds.push(
      () => `${indent}if (${value()}) {\n${inner()}\n${indent}}`,
      () =>
        `${indent}for (const ${name} of ${value()}) {\n${inner()}\n${indent}}`,
      () =>
        `${indent}while (${value()}) {\n${inner()}\n${indent}} // ${random.pick(WORDS)}`,
      () =>
        `${indent}try {\n${inner()}\n${indent}} catch (err) {\n${inner()}\n${indent}}`,
    );
  }
  return random.pick(kinds)();
}

function block(random: Random, indent: string, depth: number): string {
  return Array.from({ length: 1 + random.int(4) }, () =>
    statement(random, indent, depth),
  ).join('\n');
}

/** Made-up JavaScript of about this many lines. Every seed gives a different program. */
export function program(seed: number, lines: number): string {
  const random = randomFrom(seed);
  const parts: string[] = [];
  for (let count = 0; count < lines;) {
    const name = `${random.pick(NAMES)}${random.int(1000)}`;
    const part = `function ${name}(${random.pick(NAMES)}, ${random.pick(NAMES)}) {\n${block(random, '  ', 2)}\n}\n`;
    parts.push(part);
    count += part.split('\n').length;
  }
  return parts.join('\n');
}

/** Made-up prose of this many words. */
export function essay(seed: number, words: number): string {
  const random = randomFrom(seed);
  return Array.from({ length: words }, (_, i) =>
    i % 12 === 11 ? `${random.pick(WORDS)}.\n` : random.pick(WORDS),
  ).join(' ');
}

/** The same program with other names, comments and layout. */
export function disguise(source: string, seed: number): string {
  const random = randomFrom(seed);
  const renamed = new Map(
    NAMES.map((name) => [name, `${name}_${random.int(1e6)}`]),
  );
  return source
    .replace(/[a-z]+/g, (word) => renamed.get(word) ?? word)
    .split('\n')
    .map((line) =>
      random.next() < 0.2
        ? `${line} // ${random.pick(WORDS)} ${random.pick(WORDS)}`
        : line.replace(/^ +/, (space) => space.repeat(2)),
    )
    .join('\n');
}

export function printOf(
  files: string | Record<string, string>,
  kind: 'CODE' | 'TEXT' = 'CODE',
): Promise<SubmissionFingerprintData> {
  const byPath = typeof files === 'string' ? { 'main.js': files } : files;
  return fingerprint({
    files: Object.entries(byPath).map(([path, text]) => ({
      path,
      kind,
      text,
    })),
    binarySha256: null,
    isPartial: false,
  });
}

/** One student per submission, with solution ids 1, 2, 3... */
export async function classOf(
  submissions: (string | Record<string, string>)[],
  kind: 'CODE' | 'TEXT' = 'CODE',
): Promise<StudentWork[]> {
  const work: StudentWork[] = [];
  for (const [i, files] of submissions.entries()) {
    work.push({ solutionId: i + 1, ...(await printOf(files, kind)) });
  }
  return work;
}
