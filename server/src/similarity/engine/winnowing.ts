export interface Fingerprint {
  hash: number;
  /** The first of the k tokens it covers. */
  position: number;
}

const BASE = 0x01000193;

/** Spreads similar inputs over the whole range, so a small hash is a random pick. */
function scramble(hash: number): number {
  let h = hash;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A hash of every run of k tokens, each worked out from the one before it. */
export function kgramHashes(tokens: Uint32Array, k: number): Uint32Array {
  const count = tokens.length - k + 1;
  if (count <= 0) return new Uint32Array(0);
  const hashes = new Uint32Array(count);
  let highest = 1;
  for (let i = 1; i < k; i++) highest = Math.imul(highest, BASE);
  let rolling = 0;
  for (let i = 0; i < k; i++) {
    rolling = (Math.imul(rolling, BASE) + tokens[i]) | 0;
  }
  hashes[0] = scramble(rolling);
  for (let i = 1; i < count; i++) {
    rolling = (rolling - Math.imul(tokens[i - 1], highest)) | 0;
    rolling = (Math.imul(rolling, BASE) + tokens[i + k - 1]) | 0;
    hashes[i] = scramble(rolling);
  }
  return hashes;
}

/**
 * Winnowing (Schleimer, Wilkerson and Aiken, the algorithm behind MOSS): of every w runs of k
 * tokens in a row, keep the smallest hash. Two files that share at least w + k - 1 tokens in a
 * row always keep a hash in common, whatever surrounds them.
 */
export function winnow(
  tokens: Uint32Array,
  { k, w }: { k: number; w: number },
): Fingerprint[] {
  const hashes = kgramHashes(tokens, k);
  const picked: Fingerprint[] = [];
  if (hashes.length === 0) return picked;
  let smallest = -1;
  const lastStart = Math.max(0, hashes.length - w);
  for (let start = 0; start <= lastStart; start++) {
    const end = Math.min(start + w, hashes.length);
    if (smallest < start) {
      // The last pick left the window: look through all of it, preferring the rightmost
      smallest = start;
      for (let i = start + 1; i < end; i++) {
        if (hashes[i] <= hashes[smallest]) smallest = i;
      }
    } else if (hashes[end - 1] <= hashes[smallest]) {
      smallest = end - 1;
    } else {
      continue;
    }
    picked.push({ hash: hashes[smallest], position: smallest });
  }
  return picked;
}
