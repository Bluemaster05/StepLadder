/** Sorted, without repeats. Sorts the array it is given. */
export function sortUnique(hashes: Uint32Array): Uint32Array {
  hashes.sort();
  let length = 0;
  for (let i = 0; i < hashes.length; i++) {
    if (i === 0 || hashes[i] !== hashes[length - 1]) {
      hashes[length++] = hashes[i];
    }
  }
  return hashes.slice(0, length);
}

/** How many of the sorted hashes are at most `limit`. */
export function countUpTo(sorted: Uint32Array, limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle] <= limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function includesHash(sorted: Uint32Array, hash: number): boolean {
  const count = countUpTo(sorted, hash);
  return count > 0 && sorted[count - 1] === hash;
}

export function concatHashes(arrays: readonly Uint32Array[]): Uint32Array {
  const result = new Uint32Array(
    arrays.reduce((sum, array) => sum + array.length, 0),
  );
  let at = 0;
  for (const array of arrays) {
    result.set(array, at);
    at += array.length;
  }
  return result;
}

export function toBytes(hashes: Uint32Array): Buffer {
  const bytes = Buffer.alloc(hashes.length * 4);
  for (let i = 0; i < hashes.length; i++) bytes.writeUInt32LE(hashes[i], i * 4);
  return bytes;
}

export function fromBytes(bytes: Uint8Array): Uint32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hashes = new Uint32Array(bytes.byteLength >>> 2);
  for (let i = 0; i < hashes.length; i++) {
    hashes[i] = view.getUint32(i * 4, true);
  }
  return hashes;
}
