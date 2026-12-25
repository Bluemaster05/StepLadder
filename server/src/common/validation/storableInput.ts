/** Deeper than anything the API takes; far deeper input overflows the validator's stack. */
const MAX_DEPTH = 32;
export const TOO_DEEP =
  'Request data is nested too deeply. Reduce the nesting depth and try again.';

// NUL, or half of a surrogate pair. Postgres can't store either in text or json.
const UNSTORABLE = /\0|\p{Surrogate}/u;

/**
 * Why input can't be processed whatever its DTO says, or null when it can: text Postgres
 * can't store, or nesting so deep that walking it recursively would overflow the stack.
 */
export function unstorableInputReason(input: unknown): string | null {
  const pending: { value: unknown; depth: number }[] = [
    { value: input, depth: 0 },
  ];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { value, depth } = next;
    if (typeof value === 'string') {
      if (UNSTORABLE.test(value)) {
        return 'Text contains unsupported characters. Remove any invalid characters and try again.';
      }
      continue;
    }
    if (typeof value !== 'object' || value === null) continue;
    if (depth >= MAX_DEPTH) {
      return TOO_DEEP;
    }
    for (const [key, item] of Object.entries(value)) {
      pending.push({ value: key, depth }, { value: item, depth: depth + 1 });
    }
  }
  return null;
}

/**
 * The value with what Postgres can't store in text or json taken out, for text we don't get
 * to refuse, such as a grader's output or a log.
 */
export function storable<T>(value: T): T {
  return cleaned(value) as T;
}

function cleaned(value: unknown): unknown {
  if (typeof value === 'string') {
    return UNSTORABLE.test(value)
      ? value.replace(/\0/g, '').replace(/\p{Surrogate}/gu, '\ufffd')
      : value;
  }
  if (Array.isArray(value)) return value.map(cleaned);
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [cleaned(key), cleaned(item)]),
  );
}
