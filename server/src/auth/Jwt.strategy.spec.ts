import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { JwtStrategy } from './Jwt.strategy';
import { Role } from '../users/enums/role.enum';

type Extractor = (req: Request | undefined) => string | null;

function isExtractor(value: unknown): value is Extractor {
  return typeof value === 'function';
}

describe('JwtStrategy', () => {
  const getOrThrow = vi.fn();
  const configService = { getOrThrow } as unknown as ConfigService;
  let strategy: JwtStrategy;

  const makeRequest = (init: {
    cookies?: Record<string, string>;
    authorization?: string;
  }): Request =>
    ({
      cookies: init.cookies,
      headers: init.authorization ? { authorization: init.authorization } : {},
    }) as unknown as Request;

  const extractor = (): Extractor => {
    const fn: unknown = Reflect.get(strategy, '_jwtFromRequest');
    if (!isExtractor(fn)) throw new Error('jwtFromRequest not found');
    return fn;
  };

  beforeEach(() => {
    getOrThrow.mockReset().mockReturnValue('test-secret');
    strategy = new JwtStrategy(configService);
  });

  it('reads the JWT secret from config', () => {
    expect(getOrThrow).toHaveBeenCalledWith('JWT_SECRET');
  });

  it('fails to construct when JWT_SECRET is missing', () => {
    getOrThrow.mockImplementation(() => {
      throw new Error('JWT_SECRET missing');
    });
    expect(() => new JwtStrategy(configService)).toThrow('JWT_SECRET missing');
  });

  describe('validate', () => {
    it('maps the JWT payload to the request user', () => {
      expect(
        strategy.validate({
          sub: 7,
          email: 'a@b.com',
          roles: ['TEACHER', 'PLATFORM_ADMIN'],
        }),
      ).toEqual({
        id: 7,
        email: 'a@b.com',
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
    });

    it('reads the single role of a token issued before multiple roles', () => {
      expect(
        strategy.validate({ sub: 7, email: 'a@b.com', role: 'TEACHER' }),
      ).toEqual({ id: 7, email: 'a@b.com', roles: [Role.TEACHER] });
    });

    it('drops values that are not roles', () => {
      expect(
        strategy.validate({
          sub: 7,
          email: 'a@b.com',
          roles: ['TEACHER', 'ROOT', 5],
        }).roles,
      ).toEqual([Role.TEACHER]);
      expect(strategy.validate({ sub: 7, email: 'a@b.com' }).roles).toEqual([]);
    });

    it('drops extra claims', () => {
      const payload = {
        sub: 1,
        email: 'x@y.com',
        roles: ['STUDENT'],
        iat: 1,
        exp: 2,
      };
      expect(strategy.validate(payload)).toEqual({
        id: 1,
        email: 'x@y.com',
        roles: [Role.STUDENT],
      });
    });
  });

  describe('token extraction', () => {
    it('reads the access_token cookie first', () => {
      const req = makeRequest({
        cookies: { access_token: 'cookie-token' },
        authorization: 'Bearer header-token',
      });
      expect(extractor()(req)).toBe('cookie-token');
    });

    it('falls back to the bearer header', () => {
      const req = makeRequest({ authorization: 'Bearer header-token' });
      expect(extractor()(req)).toBe('header-token');
    });

    it('returns null with no cookie or header', () => {
      expect(extractor()(makeRequest({ cookies: {} }))).toBeNull();
    });
  });
});
