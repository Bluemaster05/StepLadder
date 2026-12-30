import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { AuthService } from './auth.service';
import { RefreshTokensService } from './refresh-tokens.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';

vi.mock('argon2', () => ({
  hash: vi.fn(),
  verify: vi.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;

  const mockUsersService = { findByEmail: vi.fn() };
  const mockJwtService = { sign: vi.fn() };
  const mockRefreshTokensService = {
    createRefreshToken: vi.fn(),
    rotateRefreshToken: vi.fn(),
    revokeRefreshToken: vi.fn(),
  };

  const user = Object.assign(new User(), {
    id: 5,
    email: 'teacher@example.com',
    roles: [Role.TEACHER],
    hashedPassword: '$argon2id$real-hash',
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(argon2.hash).mockResolvedValue('$argon2id$dummy-hash');
    vi.mocked(argon2.verify).mockResolvedValue(false);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: RefreshTokensService, useValue: mockRefreshTokensService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('validateUser', () => {
    it('recovers when the server was too busy for the first unknown email', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      vi.mocked(argon2.hash).mockRejectedValueOnce(new Error('busy'));
      await expect(service.validateUser('x@x.edu', 'pw')).rejects.toThrow(
        'busy',
      );
      await expect(service.validateUser('x@x.edu', 'pw')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('returns the user when the password matches', async () => {
      mockUsersService.findByEmail.mockResolvedValue(user);
      vi.mocked(argon2.verify).mockResolvedValue(true);

      await expect(
        service.validateUser('teacher@example.com', 'correct'),
      ).resolves.toBe(user);
      expect(mockUsersService.findByEmail).toHaveBeenCalledWith(
        'teacher@example.com',
      );
      expect(argon2.verify).toHaveBeenCalledWith(
        '$argon2id$real-hash',
        'correct',
      );
    });

    it('throws Unauthorized for a wrong password', async () => {
      mockUsersService.findByEmail.mockResolvedValue(user);
      vi.mocked(argon2.verify).mockResolvedValue(false);

      await expect(
        service.validateUser('teacher@example.com', 'wrong'),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));
    });

    it('throws the same Unauthorized error for an unknown email', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      await expect(
        service.validateUser('nobody@example.com', 'whatever'),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));
    });

    it('runs a dummy verify for unknown emails to even out timing', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      await expect(
        service.validateUser('nobody@example.com', 'whatever'),
      ).rejects.toThrow(UnauthorizedException);
      expect(argon2.hash).toHaveBeenCalledWith('dummy_password');
      expect(argon2.verify).toHaveBeenCalledWith(
        '$argon2id$dummy-hash',
        'whatever',
      );
    });

    it('propagates lookup errors', async () => {
      mockUsersService.findByEmail.mockRejectedValue(new Error('db down'));
      await expect(service.validateUser('a@b.com', 'x')).rejects.toThrow(
        'db down',
      );
    });

    it('waits for the dummy verify before rejecting an unknown email', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      let finishVerify: (valid: boolean) => void = () => undefined;
      vi.mocked(argon2.verify).mockReturnValue(
        new Promise<boolean>((resolve) => (finishVerify = resolve)),
      );

      let settled = false;
      const result = service
        .validateUser('nobody@example.com', 'whatever')
        .finally(() => (settled = true));
      // Let the lookup and hash resolve; the verify is still pending
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(settled).toBe(false);

      finishVerify(false);
      await expect(result).rejects.toThrow(UnauthorizedException);
    });

    it('surfaces a failing dummy verify instead of leaving it unhandled', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      vi.mocked(argon2.verify).mockRejectedValue(new Error('argon2 failed'));

      await expect(
        service.validateUser('nobody@example.com', 'whatever'),
      ).rejects.toThrow('argon2 failed');
    });

    it('hashes the dummy password once, and never for known users', async () => {
      mockUsersService.findByEmail.mockResolvedValue(user);
      vi.mocked(argon2.verify).mockResolvedValue(true);
      await service.validateUser(user.email, 'pw');
      expect(argon2.hash).not.toHaveBeenCalled();

      mockUsersService.findByEmail.mockResolvedValue(null);
      vi.mocked(argon2.verify).mockResolvedValue(false);
      await expect(service.validateUser('a@b.com', 'x')).rejects.toThrow();
      await expect(service.validateUser('c@d.com', 'y')).rejects.toThrow();
      expect(argon2.hash).toHaveBeenCalledTimes(1);
    });
  });

  describe('generateAccessToken / login', () => {
    it('signs a payload with sub, email and role', () => {
      mockJwtService.sign.mockReturnValue('signed.jwt');

      expect(service.generateAccessToken(user)).toBe('signed.jwt');
      expect(mockJwtService.sign).toHaveBeenCalledWith({
        sub: 5,
        email: 'teacher@example.com',
        roles: [Role.TEACHER],
      });
    });

    it('login returns an access token for the user', () => {
      mockJwtService.sign.mockReturnValue('login.jwt');
      expect(service.login(user)).toBe('login.jwt');
      expect(mockJwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 5 }),
      );
    });
  });

  describe('refresh tokens', () => {
    it('createRefreshToken delegates to RefreshTokensService', async () => {
      mockRefreshTokensService.createRefreshToken.mockResolvedValue('raw');
      await expect(service.createRefreshToken(user)).resolves.toBe('raw');
      expect(mockRefreshTokensService.createRefreshToken).toHaveBeenCalledWith(
        user,
      );
    });

    it('refresh rotates the token and issues a new access token', async () => {
      mockRefreshTokensService.rotateRefreshToken.mockResolvedValue({
        user,
        newRefreshToken: 'new-raw',
      });
      mockJwtService.sign.mockReturnValue('new.jwt');

      await expect(service.refresh('old-raw')).resolves.toEqual({
        accessToken: 'new.jwt',
        refreshToken: 'new-raw',
      });
      expect(mockRefreshTokensService.rotateRefreshToken).toHaveBeenCalledWith(
        'old-raw',
      );
    });

    it('refresh propagates rotation failures without signing', async () => {
      mockRefreshTokensService.rotateRefreshToken.mockRejectedValue(
        new UnauthorizedException('Refresh token has expired'),
      );

      await expect(service.refresh('old-raw')).rejects.toThrow(
        'Refresh token has expired',
      );
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });

    it('revokeRefreshToken delegates to RefreshTokensService', async () => {
      mockRefreshTokensService.revokeRefreshToken.mockResolvedValue(undefined);
      await expect(service.revokeRefreshToken('raw')).resolves.toBeUndefined();
      expect(mockRefreshTokensService.revokeRefreshToken).toHaveBeenCalledWith(
        'raw',
      );
    });
  });
});
