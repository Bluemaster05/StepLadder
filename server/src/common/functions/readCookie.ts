import type { Request } from 'express';

/**
 * A cookie's value, or undefined if it's missing. Express types cookies as `any`, and
 * cookie-parser turns "j:{...}" cookies into objects, so anything but a string is ignored.
 */
export function readCookie(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === 'string' ? value : undefined;
}
