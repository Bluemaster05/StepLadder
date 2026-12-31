// The tests for the text stats lab: what to call in the student's file, and what it must return.

export interface TestCase {
  name: string;
  calls: { name: string; args: string[]; expected: string | number | boolean | null }[];
}

export const TESTS: TestCase[] = [
  {
    name: 'wordCount counts words, ignoring punctuation and extra spaces',
    calls: [
      { name: 'wordCount', args: ['Hello,   world! Hello.'], expected: 3 },
      { name: 'wordCount', args: [''], expected: 0 },
    ],
  },
  {
    name: 'wordCount keeps apostrophes inside words',
    calls: [{ name: 'wordCount', args: ["don't stop"], expected: 2 }],
  },
  {
    name: 'mostCommonWord ignores case',
    calls: [{ name: 'mostCommonWord', args: ['The cat and THE dog and the bird'], expected: 'the' }],
  },
  {
    name: 'mostCommonWord breaks ties by first appearance, null for no words',
    calls: [
      { name: 'mostCommonWord', args: ['b a b a'], expected: 'b' },
      { name: 'mostCommonWord', args: ['  !! '], expected: null },
    ],
  },
  {
    name: 'capitalizeWords capitalizes each word and keeps spacing',
    calls: [{ name: 'capitalizeWords', args: ['hello  big world'], expected: 'Hello  Big World' }],
  },
  {
    name: 'isAnagram ignores case, spaces and punctuation',
    calls: [
      { name: 'isAnagram', args: ['Dormitory', 'dirty room!'], expected: true },
      { name: 'isAnagram', args: ['abc', 'abd'], expected: false },
    ],
  },
];
