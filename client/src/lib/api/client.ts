import createClient from 'openapi-fetch';
import type { paths } from './schema';

const baseUrl = 'http://localhost:4000';

export const client = createClient<paths>({
  baseUrl: baseUrl,
  credentials: 'include',
  fetch: customFetch
});

async function getCsrfToken(): Promise<string> {
  const response = await fetch(`${baseUrl}/csrf-token`, {
    credentials: 'include'
  });
  const data: { token?: unknown } = await response.json();
  const token = data.token;
  if (typeof token !== 'string') {
    return '';
  }
  return token;
}

async function customFetch(input: Request): Promise<Response> {
  const method = input.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return fetch(input);
  }
  const csrfToken = await getCsrfToken();
  const headers = new Headers(input.headers);
  if (csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  return fetch(new Request(input, { headers }));
}