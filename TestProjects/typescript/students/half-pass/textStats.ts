// Text stats lab, half done: word counts and capitalizing work, the rest has gaps
// (expected 3 of 6 tests).

export function wordCount(text: string): number {
  // Good enough for these inputs
  return text.split(' ').filter((word) => word.length > 0).length;
}

export function mostCommonWord(text: string): string | null {
  // Case-sensitive, and never returns null
  const counts = new Map<string, number>();
  let best = '';
  for (const word of text.split(' ').filter((w) => w.length > 0)) {
    const count = (counts.get(word) ?? 0) + 1;
    counts.set(word, count);
    if (count > (counts.get(best) ?? 0)) best = word;
  }
  return best;
}

export function capitalizeWords(text: string): string {
  return text
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

export function isAnagram(a: string, b: string): boolean {
  // Ignores case but not spaces or punctuation
  const key = (s: string) => s.toLowerCase().split('').sort().join('');
  return key(a) === key(b);
}
