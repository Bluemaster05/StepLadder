interface Origins {
  /** The site's public address (SITE_URL), when it's known at build time. */
  siteUrl?: string;
  /** NEXT_PUBLIC_API_URL: empty when the API is under this site's own /api. */
  apiUrl: string;
}

function originOf(url: string | undefined): string | null {
  return url && URL.canParse(url) ? new URL(url).origin : null;
}

/** http://… → ws://…, https://… → wss://… */
const socketOrigin = (origin: string) => origin.replace(/^http/, 'ws');

/**
 * What pages may load and who may show them. If someone gets their own HTML onto a page, this
 * keeps it from loading scripts, sending what it reads to another site, or posting a form to
 * one. Teachers' step pages and rich text use images, video, styles and fonts from any site.
 *
 * Next.js puts inline scripts in every page, so inline ones have to be allowed. Naming them
 * with a nonce instead would mean rendering every page anew for each request.
 */
export function contentSecurityPolicy({ siteUrl, apiUrl }: Origins): string {
  const site = originOf(siteUrl);
  const api = originOf(apiUrl);
  const isHttps = site?.startsWith('https:') ?? false;
  const web = isHttps ? ['https:'] : ['https:', 'http:'];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'"],
    'style-src': ["'self'", "'unsafe-inline'", ...web],
    'img-src': ["'self'", 'data:', 'blob:', ...web],
    'font-src': ["'self'", 'data:', ...web],
    'media-src': ["'self'", 'data:', 'blob:', ...web],
    // The API, its live output, and playground terminals (WebSockets). Not every browser takes
    // 'self' to include those
    'connect-src': [
      "'self'",
      ...[site && socketOrigin(site), api, api && socketOrigin(api)].filter((o) => o !== null),
    ],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    ...(isHttps && { 'upgrade-insecure-requests': [] }),
  };
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(' '))
    .join('; ');
}

/** Headers for every page. The API sets its own (helmet in server/src/main.ts). */
export function securityHeaders(origins: Origins): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(origins) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    // Links in emails have their token in the address, which other sites shouldn't be sent
    { key: 'Referrer-Policy', value: 'same-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ];
}
