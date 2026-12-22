import { doubleCsrf } from 'csrf-csrf';
import { readCookie } from './common/functions/readCookie';

const { doubleCsrfProtection, generateCsrfToken } = doubleCsrf({
  getSecret: () => {
    if (!process.env.CSRF_SECRET) throw new Error('CSRF_SECRET is not defined');
    return process.env.CSRF_SECRET;
  },
  getSessionIdentifier: (req) => readCookie(req, 'access_token') ?? '',
  cookieName: '__csrf',
  cookieOptions: {
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: false,
    path: '/',
  },
  getCsrfTokenFromRequest: (req) => req.headers['x-csrf-token'],
});

export { doubleCsrfProtection, generateCsrfToken };
