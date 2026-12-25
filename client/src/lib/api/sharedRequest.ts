import type { ApiResponse } from './types/ApiResponse.type';

/** How long an answer is reused. Changes made in this tab clear it sooner. */
const FRESH_MS = 30_000;

const clearFns = new Set<() => void>();

/**
 * Forgets every shared answer. The API client calls this after each change it sends, so the
 * next read is always up to date with what the user just did.
 */
export function clearSharedRequests(): void {
  clearFns.forEach((clear) => clear());
}

export interface SharedRequest<Args extends unknown[], T> {
  (...args: Args): Promise<ApiResponse<T>>;
  /** Forgets this request's answers, for every set of arguments. */
  clear: () => void;
}

/**
 * Wraps a read that several parts of a page make at once (the sidebar, a route guard and the
 * page itself), so they share one request and pages opened soon after reuse the answer.
 * Failures aren't kept. Callers get the same object, so they must not modify it.
 */
export function sharedRequest<Args extends unknown[], T>(
  load: (...args: Args) => Promise<ApiResponse<T>>
): SharedRequest<Args, T> {
  const entries = new Map<string, { promise: Promise<ApiResponse<T>>; expiresAt: number }>();
  const clear = () => entries.clear();

  const get = (...args: Args): Promise<ApiResponse<T>> => {
    // On the server this memory would be shared between users
    if (typeof window === 'undefined') return load(...args);

    const key = JSON.stringify(args);
    const known = entries.get(key);
    if (known && known.expiresAt > Date.now()) return known.promise;

    const entry = { promise: load(...args), expiresAt: Number.POSITIVE_INFINITY };
    entries.set(key, entry);
    const forget = () => {
      if (entries.get(key) === entry) entries.delete(key);
    };
    entry.promise.then((res) => {
      if (res.success) entry.expiresAt = Date.now() + FRESH_MS;
      else forget();
    }, forget);
    return entry.promise;
  };

  clearFns.add(clear);
  return Object.assign(get, { clear });
}
