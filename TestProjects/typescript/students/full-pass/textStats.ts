// Text stats lab: small string helpers, graded by the teacher's TypeScript tests.

/** Words are runs of letters, digits or apostrophes. */
function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

export function wordCount(text: string): number {
  return words(text).length;
}

/** The most frequent word (lowercased); ties go to the word that appears first. Null for no words. */
export function mostCommonWord(text: string): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  for (const word of words(text)) {
    const count = (counts.get(word) ?? 0) + 1;
    counts.set(word, count);
    if (best === null || count > (counts.get(best) ?? 0)) {
      best = word;
    }
  }
  return best;
}

/** Capitalize the first letter of every space-separated word, keeping the rest as is. */
export function capitalizeWords(text: string): string {
  return text
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/** Same letters in any order, ignoring case, spaces and punctuation. */
export function isAnagram(a: string, b: string): boolean {
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .split('')
      .sort()
      .join('');
  return key(a) === key(b);
}
