import { doubleCsrf } from 'csrf-csrf';
import type { NextFunction, Request, Response } from 'express';
import { readCookie } from './common/functions/readCookie';

const COOKIE_NAME = '__csrf';

const csrf = doubleCsrf({
  getSecret: () => {
    if (!process.env.CSRF_SECRET) throw new Error('CSRF_SECRET is not defined');
    return process.env.CSRF_SECRET;
  },
  getSessionIdentifier: (req) => readCookie(req, 'access_token') ?? '',
  cookieName: COOKIE_NAME,
  cookieOptions: {
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: false,
    path: '/',
  },
  getCsrfTokenFromRequest: (req) => req.headers['x-csrf-token'],
});

/** cookie-parser turns a "j:{...}" cookie into an object, which csrf-csrf can't read. */
function dropUnreadableCookie(req: Request) {
  if (readCookie(req, COOKIE_NAME) !== undefined) return;
  const cookies = req.cookies as Record<string, unknown> | undefined;
  if (cookies) delete cookies[COOKIE_NAME];
}

export function doubleCsrfProtection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  dropUnreadableCookie(req);
  csrf.doubleCsrfProtection(req, res, next);
}

export function generateCsrfToken(req: Request, res: Response): string {
  dropUnreadableCookie(req);
  return csrf.generateCsrfToken(req, res);
}
