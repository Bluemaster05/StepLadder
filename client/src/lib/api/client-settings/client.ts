import createClient from 'openapi-fetch';
import type { paths } from './schema';
import { SERVER_UNREACHABLE_MESSAGE } from '../errorMessage';

// Must share a site with the client origin so SameSite cookies are sent. Inlined at build
// time; set NEXT_PUBLIC_API_URL to '' when the API is served from the same origin under /api.
const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Absolute URL of an API path, for plain links such as file downloads. */
export function apiUrl(path: string): string {
  return `${baseUrl}${path}`;
}

export const client = createClient<paths>({
  baseUrl: baseUrl,
  credentials: 'include',
  fetch: customFetch,
});

async function getCsrfToken(): Promise<string> {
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

let refreshPromise: Promise<boolean> | null = null;

async function requestRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

/**
 * Stands in for the response when fetch throws (API down, network dropped), so wrappers get
 * an `error` body like any other failure instead of a rejected promise. No `statusCode` in
 * the body, so `apiFailure` reports code "0" (no response).
 */
function unreachableResponse(): Response {
  return new Response(JSON.stringify({ message: SERVER_UNREACHABLE_MESSAGE }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

async function customFetch(input: Request): Promise<Response> {
  try {
    return await fetchWithRefresh(input);
  } catch (err) {
    // A cancelled request should still reject so the caller can tell it apart.
    if (isAbortError(err)) throw err;
    return unreachableResponse();
  }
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
    const refreshed = await requestRefresh();
    if (refreshed) {
      const retryReq = await prepareRequest(retryClone);
      return fetch(retryReq);
    }
  }

  return response;
}