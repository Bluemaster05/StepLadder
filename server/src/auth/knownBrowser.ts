import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { normalizeEmail } from '../common/functions/normalizeEmail';

/**
 * A cookie set at sign-in that says "this browser has signed in to this account before". It
 * lets nobody in. It only keeps the owner from being locked out when someone else guesses at
 * their account, or uses up the tries of a network they share.
 */
export const KNOWN_BROWSER_COOKIE = 'known_browser';
export const KNOWN_BROWSER_TTL_MS = 180 * 24 * 60 * 60 * 1000;

function sign(id: string, email: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  const key = createHmac('sha256', secret)
    .update('stepladder-known-browser')
    .digest();
  return createHmac('sha256', key)
    .update(`${id}.${normalizeEmail(email)}`)
    .digest('base64url');
}

/** A new cookie value for a browser that just signed in to this account. */
export function knownBrowserCode(email: string): string {
  const id = randomBytes(12).toString('base64url');
  return `${id}.${sign(id, email)}`;
}

/** The browser's id, if the cookie is one we made for this account. */
export function knownBrowserId(
  code: string | undefined,
  email: string,
): string | null {
  const [id, signature, ...rest] = (code ?? '').split('.');
  if (!id || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(id, email));
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? id
    : null;
}
