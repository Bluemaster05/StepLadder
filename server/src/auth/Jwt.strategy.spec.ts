import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from '@mikro-orm/postgresql';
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
  const findOne = vi.fn();
  const em = { fork: () => ({ findOne }) } as unknown as EntityManager;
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
    findOne.mockReset();
    strategy = new JwtStrategy(configService, em);
  });

  it('reads the JWT secret from config', () => {
    expect(getOrThrow).toHaveBeenCalledWith('JWT_SECRET');
  });

  it('fails to construct when JWT_SECRET is missing', () => {
    getOrThrow.mockImplementation(() => {
      throw new Error('JWT_SECRET missing');
    });
    expect(() => new JwtStrategy(configService, em)).toThrow(
      'JWT_SECRET missing',
    );
  });

  describe('validate', () => {
    it("uses the account's current email and roles, not the token's", async () => {
      findOne.mockResolvedValue({
        id: 7,
        email: 'new@b.com',
        roles: [Role.TEACHER],
      });
      const oldToken = {
        sub: 7,
        email: 'old@b.com',
        roles: ['PLATFORM_ADMIN'],
      };
      await expect(strategy.validate(oldToken)).resolves.toEqual({
        id: 7,
        email: 'new@b.com',
        roles: [Role.TEACHER],
      });
    });

    it('refuses the token of a deleted account', async () => {
      findOne.mockResolvedValue(null);
      await expect(strategy.validate({ sub: 7 })).rejects.toThrow(
        UnauthorizedException,
      );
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
