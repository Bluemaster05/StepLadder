/** For when a request never got a response, e.g. the API is down or the network dropped. */
export const SERVER_UNREACHABLE_MESSAGE = 'Could not reach the server. Try again in a moment.';

/** For views that poll, where the next request goes out without the user doing anything. */
export const SERVER_UNREACHABLE_RETRYING_MESSAGE = 'Could not reach the server. Retrying...';

/** The error code of a request that never got a response. */
export const NO_RESPONSE_CODE = '0';

/** Error body the API returns (see ErrorResponseDto on the server). */
export interface ApiErrorBody {
  // string | string[] at runtime; the generated schema can't express the union
  message?: unknown;
  statusCode?: number;
}

/**
 * Messages a framework or proxy fills in when nobody wrote one. They name the status, not
 * what went wrong, so they're replaced with a sentence for the user.
 */
const GENERIC_MESSAGES = new Set([
  'internal server error',
  'bad request',
  'unauthorized',
  'forbidden',
  'forbidden resource',
  'not found',
  'method not allowed',
  'conflict',
  'gone',
  'payload too large',
  'request entity too large',
  'file too large',
  'too many requests',
  'bad gateway',
  'service unavailable',
  'gateway timeout',
  'invalid csrf token',
]);

/** Nest's reply for a path that doesn't exist, and for an id in the URL that isn't a number. */
const GENERIC_PATTERNS = [
  /^cannot (get|post|put|patch|delete|head) \//i,
  /^validation failed \(.* is expected\)$/i,
];

function isGeneric(message: string, statusCode: number | undefined): boolean {
  // A 500 is a bug on the server; whatever it says isn't meant for users
  if (statusCode === 500) return true;
  const text = message.trim();
  return (
    text === '' ||
    GENERIC_MESSAGES.has(text.toLowerCase()) ||
    GENERIC_PATTERNS.some((pattern) => pattern.test(text))
  );
}

const STATUS_HINTS: Record<number, string> = {
  401: 'Your session has expired. Sign in again.',
  403: "You don't have permission to do this.",
  404: 'The requested item was not found.',
  413: 'The file is too large.',
  429: 'Too many requests. Wait a minute and try again.',
};
const SERVER_ERROR_HINT = 'A server error occurred. Try again in a moment.';

/** What a status means for the user, and what to do about it. */
function statusHint(statusCode: number | undefined): string | undefined {
  if (statusCode === undefined) return undefined;
  return statusCode >= 500 ? SERVER_ERROR_HINT : STATUS_HINTS[statusCode];
}

function asSentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * The human-readable reason from an API error. `message` carries the actual reason
 * (validation errors come as a list); `error` is only the HTTP status text, e.g. "Conflict".
 * With no reason worth showing, it's `fallback` (what failed) and what the status means.
 */
export function getApiErrorMessage(error: ApiErrorBody | undefined, fallback: string): string {
  const message = error?.message;
  const statusCode = error?.statusCode;
  if (Array.isArray(message)) {
    const parts = message.filter((m): m is string => typeof m === 'string' && m.trim() !== '');
    if (parts.length > 0) return parts.map(asSentence).join(' ');
  }
  if (typeof message === 'string' && !isGeneric(message, statusCode)) return message;
  const hint = statusHint(statusCode);
  return hint ? `${asSentence(fallback)} ${hint}` : fallback;
}

/**
 * Whether the same request could work if tried again: it never got a response, or the server
 * itself failed. A 4xx answer stays the same until something changes.
 */
export function isTemporaryFailure(code: string): boolean {
  return code === NO_RESPONSE_CODE || code === '429' || Number(code) >= 500;
}

/** The API answered that this isn't there for the user, rather than failing to answer. */
export function isRefused(code: string): boolean {
  return ['400', '403', '404'].includes(code);
}
