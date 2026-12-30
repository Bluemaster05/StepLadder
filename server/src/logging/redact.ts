import { StreamableFile } from '@nestjs/common';

export const REDACTED = '[redacted]';
// Per body, so one row stays small however big the request or response was
export const MAX_BODY_CHARS = 16 * 1024;
// Larger text bodies aren't parsed as JSON for redaction, just capped
export const MAX_JSON_TEXT_CHARS = 256 * 1024;
const MAX_DEPTH = 8;
// Of each list. Far more than fits in what's kept
const MAX_ITEMS = 1000;

// Keys whose values are secrets wherever they appear: headers, query, bodies
const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|csrf|hash|api[-_]?key/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

export function truncate(text: string, max = MAX_BODY_CHARS): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}… [${text.length - max} more characters]`;
}

/** A copy of `value` with secret fields replaced, safe to store. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[nested too deep]';
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ITEMS)
      .map((item) => redactValue(item, depth + 1));
  }
  if (value instanceof Date) return value;
  const json = toJsonValue(value);
  if (json !== value) return redactValue(json, depth);
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = isSensitiveKey(key) ? REDACTED : redactValue(item, depth + 1);
  }
  return result;
}

// Entities and other classes with toJSON become what JSON.stringify would see
function toJsonValue(value: object): unknown {
  if ('toJSON' in value && typeof value.toJSON === 'function') {
    return (value.toJSON as () => unknown)();
  }
  return value;
}

export function redactHeaders(
  headers: Record<string, string | string[] | number | undefined>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    const text = Array.isArray(value) ? value.join(', ') : String(value);
    result[key] = isSensitiveKey(key)
      ? REDACTED
      : // Links in emails carry their token in the page's address, which is what this holds
        key.toLowerCase() === 'referer'
        ? text.split(/[?#]/)[0]
        : text;
  }
  return result;
}

/**
 * A body that arrived (or was returned) as text. JSON text is redacted like any other
 * body; other text has no keys to go by, so it is stored as it was, capped.
 */
function serializeText(text: string): string {
  // Parsing is only worth it for text that could be a JSON object or array, and isn't so
  // big that parsing it (to keep 16 KB) would hold up the event loop
  const start = text.trimStart()[0];
  if ((start !== '{' && start !== '[') || text.length > MAX_JSON_TEXT_CHARS) {
    return truncate(text);
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === 'object') {
      return truncate(JSON.stringify(redactValue(parsed)));
    }
  } catch {
    // Not JSON
  }
  return truncate(text);
}

/** A request or response body as stored text: redacted, capped, null when there was none. */
export function serializeBody(body: unknown): string | null {
  if (body === undefined || body === null || body === '') return null;
  if (body instanceof StreamableFile) return '[file download]';
  if (Buffer.isBuffer(body)) return `[binary, ${body.length} bytes]`;
  if (typeof body === 'string') return serializeText(body);
  try {
    return truncate(JSON.stringify(redactValue(body)));
  } catch {
    return '[could not serialize body]';
  }
}
