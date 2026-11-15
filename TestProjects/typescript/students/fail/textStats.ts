// Text stats lab, mostly wrong: it compiles and runs, but almost nothing is right
// (expected 0 of 6 tests).

export function wordCount(text: string): number {
  // Counts characters, not words
  return text.length;
}

export function mostCommonWord(text: string): string | null {
  // Just the first thing before a space
  return text.split(' ')[0];
}

export function capitalizeWords(text: string): string {
  // Shouts the whole string
  return text.toUpperCase();
}

export function isAnagram(a: string, b: string): boolean {
  // Compares lengths only
  return a.length === b.length;
}
