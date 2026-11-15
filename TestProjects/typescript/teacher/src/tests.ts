// The tests for the text stats lab. Each gets the student's compiled module.

export interface StudentModule {
  wordCount?: (text: string) => number;
  mostCommonWord?: (text: string) => string | null;
  capitalizeWords?: (text: string) => string;
  isAnagram?: (a: string, b: string) => boolean;
}

export interface TestCase {
  name: string;
  run: (m: StudentModule) => void;
}

function equal(actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`expected ${e}, got ${a}`);
}

function fn<K extends keyof StudentModule>(m: StudentModule, name: K): NonNullable<StudentModule[K]> {
  const value = m[name];
  if (typeof value !== 'function') throw new Error(`${name} is not exported as a function`);
  return value as NonNullable<StudentModule[K]>;
}

export const TESTS: TestCase[] = [
  {
    name: 'wordCount counts words, ignoring punctuation and extra spaces',
    run: (m) => {
      equal(fn(m, 'wordCount')('Hello,   world! Hello.'), 3);
      equal(fn(m, 'wordCount')(''), 0);
    },
  },
  {
    name: "wordCount keeps apostrophes inside words",
    run: (m) => equal(fn(m, 'wordCount')("don't stop"), 2),
  },
  {
    name: 'mostCommonWord ignores case',
    run: (m) => equal(fn(m, 'mostCommonWord')('The cat and THE dog and the bird'), 'the'),
  },
  {
    name: 'mostCommonWord breaks ties by first appearance, null for no words',
    run: (m) => {
      equal(fn(m, 'mostCommonWord')('b a b a'), 'b');
      equal(fn(m, 'mostCommonWord')('  !! '), null);
    },
  },
  {
    name: 'capitalizeWords capitalizes each word and keeps spacing',
    run: (m) => equal(fn(m, 'capitalizeWords')('hello  big world'), 'Hello  Big World'),
  },
  {
    name: 'isAnagram ignores case, spaces and punctuation',
    run: (m) => {
      equal(fn(m, 'isAnagram')('Dormitory', 'dirty room!'), true);
      equal(fn(m, 'isAnagram')('abc', 'abd'), false);
    },
  },
];
