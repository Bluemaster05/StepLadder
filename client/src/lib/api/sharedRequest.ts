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

/** How long an answer fetched ahead waits for its page to open. */
const PREFETCH_FRESH_MS = 10_000;

const MINUTE_MS = 60_000;

const fetchedAhead = new WeakSet<object>();

/**
 * Whether an answer was already waiting when its page asked, so it can be a few seconds old.
 * Pages that show work as it happens show it, then ask again right away.
 */
export function isFetchedAhead(res: ApiResponse<unknown>): boolean {
  return fetchedAhead.has(res);
}

/**
 * The same for the same question. `from` and `to` count back from now, so "the last 24 hours"
 * asked a moment later still matches.
 */
function requestKey(args: unknown[]): string {
  return JSON.stringify(args, (name, value: unknown) => {
    if ((name === 'from' || name === 'to') && typeof value === 'string') {
      return Math.floor((Date.now() - Date.parse(value)) / MINUTE_MS);
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  });
}

export interface PrefetchableRequest<Args extends unknown[], T> {
  (...args: Args): Promise<ApiResponse<T>>;
  /**
   * Starts the request now. The next call with the same arguments gets its answer. Resolves to
   * what was found, or null, for what depends on it.
   */
  prefetch: (...args: Args) => Promise<T | null>;
}

/**
 * Wraps a read so it can start before the page that needs it opens (see `prefetchPageData`).
 * An answer fetched ahead is used once and soon, so reloads and polls always ask the server.
 */
export function prefetchable<Args extends unknown[], T>(
  load: (...args: Args) => Promise<ApiResponse<T>>
): PrefetchableRequest<Args, T> {
  const started = new Map<string, { promise: Promise<ApiResponse<T>>; expiresAt: number }>();
  clearFns.add(() => started.clear());

  const take = (key: string) => {
    const entry = started.get(key);
    started.delete(key);
    if (!entry || entry.expiresAt <= Date.now()) return null;
    // One that's still on its way is as new as asking now
    if (entry.expiresAt !== Number.POSITIVE_INFINITY) void entry.promise.then((res) => fetchedAhead.add(res));
    return entry.promise;
  };
  const get = (...args: Args) => take(requestKey(args)) ?? load(...args);

  const prefetch = (...args: Args): Promise<T | null> => {
    const key = requestKey(args);
    const known = started.get(key);
    const entry =
      known && known.expiresAt > Date.now() ? known : { promise: load(...args), expiresAt: Number.POSITIVE_INFINITY };
    // The page asks again itself after a failure
    const forget = () => {
      if (started.get(key) === entry) started.delete(key);
      return null;
    };
    if (entry !== known) {
      started.set(key, entry);
      entry.promise.then((res) => {
        if (res.success) entry.expiresAt = Date.now() + PREFETCH_FRESH_MS;
        else forget();
      }, forget);
    }
    return entry.promise.then((res) => (res.success ? res.data : null), () => null);
  };
  return Object.assign(get, { prefetch });
}
