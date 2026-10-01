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
    role: Role.TEACHER,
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

    it.todo(
      'BUG: the dummy argon2.verify for unknown emails is not awaited, so a rejection there is unhandled and the response can return before the dummy verify finishes (weakening the timing mitigation). The dummy hash is also computed, and never awaited, for known users.',
    );
  });

  describe('generateAccessToken / login', () => {
    it('signs a payload with sub, email and role', async () => {
      mockJwtService.sign.mockReturnValue('signed.jwt');

      await expect(service.generateAccessToken(user)).resolves.toBe(
        'signed.jwt',
      );
      expect(mockJwtService.sign).toHaveBeenCalledWith({
        sub: 5,
        email: 'teacher@example.com',
        role: Role.TEACHER,
      });
    });

    it('login returns an access token for the user', async () => {
      mockJwtService.sign.mockReturnValue('login.jwt');
      await expect(service.login(user)).resolves.toBe('login.jwt');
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
