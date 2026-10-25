import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from '@mikro-orm/postgresql';
import { createHash } from 'crypto';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RefreshTokensService } from './refresh-tokens.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-01-01T00:00:00.000Z');

describe('RefreshTokensService', () => {
  let service: RefreshTokensService;
  let em: MockEntityManager;
  let refreshExpiration: string | undefined;

  const mockConfigService = {
    get: vi.fn(
      (_key: string, fallback: string) => refreshExpiration ?? fallback,
    ),
  };

  const user = Object.assign(new User(), {
    id: 42,
    email: 'u@example.com',
    roles: [Role.STUDENT],
  });

  const makeToken = (overrides: Partial<RefreshToken> = {}): RefreshToken =>
    Object.assign(new RefreshToken(), {
      id: 1,
      user,
      tokenHash: sha256('old-token'),
      expiresAt: new Date(NOW.getTime() + DAY_MS),
      isRevoked: false,
      ...overrides,
    });

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    refreshExpiration = undefined;
    em = createMockEntityManager();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RefreshTokensService,
        { provide: EntityManager, useValue: asEntityManager(em) },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<RefreshTokensService>(RefreshTokensService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('getRefreshTokenTtlMs', () => {
    it('defaults to 7 days when JWT_REFRESH_EXPIRATION is unset', () => {
      expect(service.getRefreshTokenTtlMs()).toBe(7 * DAY_MS);
      expect(mockConfigService.get).toHaveBeenCalledWith(
        'JWT_REFRESH_EXPIRATION',
        '7d',
      );
    });

    it.each([
      ['30s', 30 * 1000],
      ['15m', 15 * 60 * 1000],
      ['2h', 2 * 60 * 60 * 1000],
      ['3d', 3 * DAY_MS],
      ['5', 5 * DAY_MS],
    ])('parses %s', (raw, expected) => {
      refreshExpiration = raw;
      expect(service.getRefreshTokenTtlMs()).toBe(expected);
    });

    it.each(['', 'abc', '1w', '-1d', '1.5h', ' 7d'])(
      'falls back to 7 days for invalid value %j',
      (raw) => {
        refreshExpiration = raw;
        expect(service.getRefreshTokenTtlMs()).toBe(7 * DAY_MS);
      },
    );
  });

  describe('createRefreshToken', () => {
    it('stores only the hash and returns the raw token', async () => {
      const raw = await service.createRefreshToken(user);

      expect(raw).toMatch(/^[0-9a-f]{80}$/);
      expect(em.create).toHaveBeenCalledWith(RefreshToken, {
        user,
        tokenHash: sha256(raw),
        expiresAt: new Date(NOW.getTime() + 7 * DAY_MS),
        isRevoked: false,
      });
      expect(em.persist).toHaveBeenCalledWith(
        expect.objectContaining({ tokenHash: sha256(raw) }),
      );
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('uses the configured ttl', async () => {
      refreshExpiration = '1h';
      await service.createRefreshToken(user);
      expect(em.create).toHaveBeenCalledWith(
        RefreshToken,
        expect.objectContaining({
          expiresAt: new Date(NOW.getTime() + 60 * 60 * 1000),
        }),
      );
    });

    it('returns a different token each call', async () => {
      const a = await service.createRefreshToken(user);
      const b = await service.createRefreshToken(user);
      expect(a).not.toBe(b);
    });
  });

  describe('rotateRefreshToken', () => {
    it('throws Unauthorized for an unknown token', async () => {
      em.findOne.mockResolvedValue(null);

      await expect(service.rotateRefreshToken('nope')).rejects.toThrow(
        new UnauthorizedException('Invalid refresh token'),
      );
      expect(em.findOne).toHaveBeenCalledWith(
        RefreshToken,
        { tokenHash: sha256('nope') },
        { populate: ['user'] },
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('revokes every token for the user when a rotated token is reused', async () => {
      const reused = makeToken({ isRevoked: true, replacedByTokenHash: 'h9' });
      const live1 = makeToken({ id: 2, tokenHash: 'h2' });
      const live2 = makeToken({ id: 3, tokenHash: 'h3' });
      em.findOne.mockResolvedValue(reused);
      em.find.mockResolvedValue([live1, live2]);

      await expect(service.rotateRefreshToken('old-token')).rejects.toThrow(
        new UnauthorizedException('Refresh token has been revoked'),
      );
      expect(em.find).toHaveBeenCalledWith(RefreshToken, {
        user: 42,
        isRevoked: false,
      });
      expect(live1.isRevoked).toBe(true);
      expect(live2.isRevoked).toBe(true);
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(em.create).not.toHaveBeenCalled();
    });

    it('refuses a token revoked by logout or a password change without revoking the rest', async () => {
      em.findOne.mockResolvedValue(makeToken({ isRevoked: true }));

      await expect(service.rotateRefreshToken('old-token')).rejects.toThrow(
        new UnauthorizedException('Refresh token has been revoked'),
      );
      expect(em.find).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
      expect(em.create).not.toHaveBeenCalled();
    });

    it('throws Unauthorized for an expired token without issuing a new one', async () => {
      const expired = makeToken({ expiresAt: new Date(NOW.getTime() - 1) });
      em.findOne.mockResolvedValue(expired);

      await expect(service.rotateRefreshToken('old-token')).rejects.toThrow(
        new UnauthorizedException('Refresh token has expired'),
      );
      expect(expired.isRevoked).toBe(false);
      expect(em.create).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('still accepts a token expiring exactly now', async () => {
      em.findOne.mockResolvedValue(makeToken({ expiresAt: new Date(NOW) }));
      await expect(
        service.rotateRefreshToken('old-token'),
      ).resolves.toBeDefined();
    });

    it('revokes the old token, links it to the new one and returns the user', async () => {
      const old = makeToken();
      em.findOne.mockResolvedValue(old);

      const result = await service.rotateRefreshToken('old-token');

      expect(result.user).toBe(user);
      expect(result.newRefreshToken).toMatch(/^[0-9a-f]{80}$/);
      expect(result.newRefreshToken).not.toBe('old-token');

      const newHash = sha256(result.newRefreshToken);
      expect(old.isRevoked).toBe(true);
      expect(old.replacedByTokenHash).toBe(newHash);
      expect(em.create).toHaveBeenCalledWith(RefreshToken, {
        user,
        tokenHash: newHash,
        expiresAt: new Date(NOW.getTime() + 7 * DAY_MS),
        isRevoked: false,
      });
      expect(em.persist).toHaveBeenCalledTimes(1);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });
  });

  describe('revokeRefreshToken', () => {
    it('marks a found token revoked', async () => {
      const token = makeToken();
      em.findOne.mockResolvedValue(token);

      await service.revokeRefreshToken('old-token');

      expect(em.findOne).toHaveBeenCalledWith(RefreshToken, {
        tokenHash: sha256('old-token'),
      });
      expect(token.isRevoked).toBe(true);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('does nothing for an unknown token', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.revokeRefreshToken('nope')).resolves.toBeUndefined();
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('revokeAllForUser', () => {
    it('revokes every active token for the user', async () => {
      const tokens = [makeToken({ id: 1 }), makeToken({ id: 2 })];
      em.find.mockResolvedValue(tokens);

      await service.revokeAllForUser(42);

      expect(em.find).toHaveBeenCalledWith(RefreshToken, {
        user: 42,
        isRevoked: false,
      });
      expect(tokens.every((t) => t.isRevoked)).toBe(true);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('keeps the one session it is told to', async () => {
      await service.revokeAllForUser(42, 'kept-token');

      expect(em.find).toHaveBeenCalledWith(RefreshToken, {
        user: 42,
        isRevoked: false,
        tokenHash: { $ne: sha256('kept-token') },
      });
    });

    it('still flushes when the user has no active tokens', async () => {
      em.find.mockResolvedValue([]);
      await service.revokeAllForUser(42);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });
  });
});
