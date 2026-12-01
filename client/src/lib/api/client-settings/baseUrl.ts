// Must share a site with the client origin so SameSite cookies are sent. Inlined at build
// time; set NEXT_PUBLIC_API_URL to '' when the API is served from the same origin under /api.
export const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Absolute URL of an API path, for plain links such as file downloads. */
export function apiUrl(path: string): string {
  return `${baseUrl}${path}`;
}
