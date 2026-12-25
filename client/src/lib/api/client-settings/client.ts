import createClient from 'openapi-fetch';
import type { paths } from './schema';
import { SERVER_UNREACHABLE_MESSAGE } from '../errorMessage';
import { reportApiReachable, reportPossibleOutage } from '../connectivity';
import { clearSharedRequests } from '../sharedRequest';
import { unreachableResponse, withErrorBody } from '../errorResponse';
import { reportSessionActive, reportSessionExpired } from '../session';
import { baseUrl } from './baseUrl';

export { apiUrl } from './baseUrl';

export const client = createClient<paths>({
  baseUrl: baseUrl,
  credentials: 'include',
  fetch: customFetch,
});

async function fetchCsrfToken(): Promise<string> {
  try {
    const response = await fetch(`${baseUrl}/api/auth/csrf-token`, {
      credentials: 'include',
    });
    const data: { token?: unknown } = await response.json();
    const token = data.token;
    if (typeof token !== 'string') {
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

// The first token request after signing in sets the CSRF cookie. Requests sent together share
// it, or each would get its own cookie and only the last token would match
let csrfPromise: Promise<string> | null = null;

function getCsrfToken(): Promise<string> {
  csrfPromise ??= fetchCsrfToken().finally(() => {
    csrfPromise = null;
  });
  return csrfPromise;
}

async function prepareRequest(req: Request): Promise<Request> {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return req;
  }
  const csrfToken = await getCsrfToken();
  const headers = new Headers(req.headers);
  if (csrfToken && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  return new Request(req, { headers });
}

/** `expired`: the API refused the refresh token, so the user has to sign in again. */
type RefreshResult = 'refreshed' | 'expired' | 'failed';

/**
 * Tabs share the refresh token, and the API signs the user out everywhere when one is used
 * twice. With the lock a second tab waits, then uses the token the first one got.
 */
async function oneTabAtATime(run: () => Promise<RefreshResult>): Promise<RefreshResult> {
  // Browsers only have it on https and localhost
  if (typeof navigator === 'undefined' || !navigator.locks) return run();
  return await navigator.locks.request('stepladder-token-refresh', run);
}

async function refreshSession(): Promise<RefreshResult> {
  try {
    const res = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) return 'refreshed';
    return res.status === 401 ? 'expired' : 'failed';
  } catch {
    return 'failed';
  }
}

let refreshPromise: Promise<RefreshResult> | null = null;

function requestRefresh(): Promise<RefreshResult> {
  refreshPromise ??= oneTabAtATime(refreshSession).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/** What a reverse proxy in front of the API answers when the API behind it is down. */
const GATEWAY_DOWN_STATUSES = [502, 503, 504];

/**
 * fetch for the API: adds the CSRF token, refreshes an expired session once, and always
 * answers. A failure is a response with a `{ statusCode, message }` body, whoever sent it.
 */
export async function customFetch(input: Request): Promise<Response> {
  let response: Response;
  try {
    response = await fetchWithRefresh(input);
  } catch (err) {
    // A cancelled request should still reject so the caller can tell it apart.
    if (isAbortError(err)) throw err;
    reportPossibleOutage();
    return unreachableResponse(SERVER_UNREACHABLE_MESSAGE);
  }
  // Whatever changed, don't answer the next read from before it. Visits only reorder lists, and
  // the ones they affect are cleared where they're recorded. Time spent on a
  // step only shows in analytics, which isn't shared
  if (!['GET', 'HEAD', 'OPTIONS'].includes(input.method) && !/\/(visit|activity)$/.test(input.url)) {
    clearSharedRequests();
  }
  if (GATEWAY_DOWN_STATUSES.includes(response.status)) {
    reportPossibleOutage();
  } else {
    reportApiReachable();
  }
  return withErrorBody(response);
}

/**
 * Whether the API turned the CSRF token down. The token belongs to the access token, so one
 * fetched just before another request refreshed the session no longer matches.
 */
async function isCsrfRefusal(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return typeof body === 'object' && body !== null && 'message' in body && body.message === 'invalid csrf token';
}

async function fetchWithRefresh(input: Request): Promise<Response> {
  const url = input.url || '';
  const isAuthEndpoint =
    url.includes('/api/auth/login') ||
    url.includes('/api/auth/refresh') ||
    url.includes('/api/auth/csrf-token');

  // Clone request before initial execution so it can be retried if 401 occurs
  let retryClone: Request | null = null;
  if (!isAuthEndpoint) {
    try {
      retryClone = input.clone();
    } catch {
      // ignore if stream was already locked/consumed
    }
  }

  const initialReq = await prepareRequest(input);
  const response = await fetch(initialReq);

  if (response.status === 401 && !isAuthEndpoint && retryClone) {
    const result = await requestRefresh();
    if (result === 'refreshed') {
      reportSessionActive();
      const retryReq = await prepareRequest(retryClone);
      return fetch(retryReq);
    }
    // The session may still be good, so this isn't a 401 ("sign in again")
    if (result === 'failed') return new Response(null, { status: 503 });
    reportSessionExpired();
  }

  // Refused before it reached the endpoint, so sending it again can't do anything twice
  if (retryClone && (await isCsrfRefusal(response))) {
    return fetch(await prepareRequest(retryClone));
  }

  return response;
}
