import type { Request, Response } from 'express';
import type { DoubleCsrfConfigOptions } from 'csrf-csrf';
import { vi, describe, it, expect, afterEach } from 'vitest';
import * as exported from './csrf.config';

const { captured, doubleCsrfProtection, generateCsrfToken } = vi.hoisted(() => {
  const captured: { options?: DoubleCsrfConfigOptions } = {};
  return {
    captured,
    doubleCsrfProtection: vi.fn(),
    generateCsrfToken: vi.fn(),
  };
});

vi.mock('csrf-csrf', () => ({
  doubleCsrf: vi.fn((options: DoubleCsrfConfigOptions) => {
    captured.options = options;
    return { doubleCsrfProtection, generateCsrfToken };
  }),
}));

function makeRequest(init: {
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
}): Request {
  return {
    cookies: init.cookies,
    headers: init.headers ?? {},
  } as unknown as Request;
}

describe('csrf.config', () => {
  const options = (): DoubleCsrfConfigOptions => {
    if (!captured.options) throw new Error('doubleCsrf was not called');
    return captured.options;
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('passes requests on to doubleCsrf', () => {
    const req = makeRequest({ cookies: { __csrf: 'token' } });
    const res = {} as Response;
    const next = vi.fn();
    generateCsrfToken.mockReturnValue('new token');

    exported.doubleCsrfProtection(req, res, next);

    expect(doubleCsrfProtection).toHaveBeenCalledWith(req, res, next);
    expect(exported.generateCsrfToken(req, res)).toBe('new token');
    expect(req.cookies).toEqual({ __csrf: 'token' });
  });

  it('drops a CSRF cookie that cookie-parser turned into an object', () => {
    const req = {
      cookies: { __csrf: { a: 1 }, access_token: 'x' },
      headers: {},
    } as unknown as Request;

    exported.generateCsrfToken(req, {} as Response);

    expect(req.cookies).toEqual({ access_token: 'x' });
  });

  it('uses the __csrf cookie with strict, non-httpOnly options on /', () => {
    expect(options().cookieName).toBe('__csrf');
    expect(options().cookieOptions).toEqual({
      sameSite: 'strict',
      secure: false,
      httpOnly: false,
      path: '/',
    });
  });

  it('marks the cookie secure in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    await vi.importActual('./csrf.config');
    expect(options().cookieOptions?.secure).toBe(true);
  });

  describe('getSecret', () => {
    it('returns CSRF_SECRET', () => {
      vi.stubEnv('CSRF_SECRET', 'super-secret');
      expect(options().getSecret(makeRequest({}))).toBe('super-secret');
    });

    it('throws when CSRF_SECRET is missing', () => {
      vi.stubEnv('CSRF_SECRET', '');
      expect(() => options().getSecret(makeRequest({}))).toThrow(
        'CSRF_SECRET is not defined',
      );
    });
  });

  describe('getSessionIdentifier', () => {
    it('binds the token to the access_token cookie', () => {
      const req = makeRequest({ cookies: { access_token: 'jwt-value' } });
      expect(options().getSessionIdentifier(req)).toBe('jwt-value');
    });

    it('falls back to an empty string with no access_token cookie', () => {
      expect(options().getSessionIdentifier(makeRequest({ cookies: {} }))).toBe(
        '',
      );
    });

    it('falls back to an empty string when cookies are not parsed', () => {
      expect(options().getSessionIdentifier(makeRequest({}))).toBe('');
    });
  });

  describe('getCsrfTokenFromRequest', () => {
    it('reads the x-csrf-token header', () => {
      const getToken = options().getCsrfTokenFromRequest;
      if (!getToken) throw new Error('getCsrfTokenFromRequest not set');
      const req = makeRequest({ headers: { 'x-csrf-token': 'tok' } });
      expect(getToken(req)).toBe('tok');
    });

    it('returns undefined without the header', () => {
      const getToken = options().getCsrfTokenFromRequest;
      if (!getToken) throw new Error('getCsrfTokenFromRequest not set');
      expect(getToken(makeRequest({}))).toBeUndefined();
    });
  });
});
