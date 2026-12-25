/** Most of one file shown in a file viewer. */
export const MAX_VIEWED_BYTES = 1024 * 1024;

/** Whether contents have a NUL byte near the start, which text files don't. */
export function looksBinary(content: Buffer): boolean {
  return content.subarray(0, 8192).includes(0);
}
