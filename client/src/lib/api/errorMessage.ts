/** For when a request never got a response, e.g. the API is down or the network dropped. */
export const SERVER_UNREACHABLE_MESSAGE = 'Could not reach the server. Try again in a moment.';

/** For views that poll, where the next request goes out without the user doing anything. */
export const SERVER_UNREACHABLE_RETRYING_MESSAGE = 'Could not reach the server. Retrying...';

/** Error body the API returns (see ErrorResponseDto on the server). */
interface ApiErrorBody {
  // string | string[] at runtime; the generated schema can't express the union
  message?: unknown;
}

/**
 * The human-readable reason from an API error. `message` carries the actual reason
 * (validation errors come as a list); `error` is only the HTTP status text, e.g. "Conflict".
 */
export function getApiErrorMessage(error: ApiErrorBody | undefined, fallback: string): string {
  const message = error?.message;
  if (Array.isArray(message)) {
    const parts = message.filter((m): m is string => typeof m === 'string' && m.trim() !== '');
    if (parts.length > 0) return parts.join(' ');
  }
  if (typeof message === 'string' && message.trim() !== '') return message;
  return fallback;
}
