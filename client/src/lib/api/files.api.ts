import { customFetch } from './client-settings/client';
import { baseUrl } from './client-settings/baseUrl';
import { getApiErrorMessage } from './errorMessage';
import type { ApiResponse } from './types/ApiResponse.type';

/** Whether a link goes straight to the API, e.g. to download a file. */
export function isApiUrl(href: string): boolean {
  const api = new URL(baseUrl || '/', window.location.href);
  const url = new URL(href, window.location.href);
  return url.origin === api.origin && url.pathname.startsWith('/api/');
}

/**
 * Whether the browser can open this file now. It refreshes an expired session on the way,
 * which following the link can't: the browser would show the API's JSON error as a page.
 */
export async function checkApiFile(url: string): Promise<ApiResponse<void>> {
  const res = await customFetch(new Request(url, { method: 'HEAD', credentials: 'include' }));
  if (res.ok) return { success: true, data: undefined, error: null };
  const body: { statusCode?: number; message?: unknown } = await res.json();
  return {
    success: false,
    data: null,
    error: {
      message: getApiErrorMessage(body, 'Could not open file'),
      code: String(body.statusCode ?? 0),
    },
  };
}
