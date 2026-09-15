import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from '@mikro-orm/postgresql';
import * as crypto from 'crypto';
import { RefreshToken } from './entities/refresh-token.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class RefreshTokensService {
  constructor(
    private readonly em: EntityManager,
    private readonly configService: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  getRefreshTokenTtlMs(): number {
    const rawExpiration = this.configService.get<string>(
      'JWT_REFRESH_EXPIRATION',
      '7d',
    );
    return this.parseDurationToMs(rawExpiration);
  }

  private parseDurationToMs(duration: string): number {
    const match = duration.match(/^(\d+)([smhd])?$/);
    if (!match) {
      return 7 * 24 * 60 * 60 * 1000; // default 7 days
    }
    const value = parseInt(match[1], 10);
    const unit = match[2];
    switch (unit) {
      case 's':
        return value * 1000;
      case 'm':
        return value * 60 * 1000;
      case 'h':
        return value * 60 * 60 * 1000;
      case 'd':
      default:
        return value * 24 * 60 * 60 * 1000;
    }
  }

  async createRefreshToken(user: User): Promise<string> {
    const rawToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const ttlMs = this.getRefreshTokenTtlMs();
    const expiresAt = new Date(Date.now() + ttlMs);

    const refreshToken = this.em.create(RefreshToken, {
      user,
      tokenHash,
      expiresAt,
      isRevoked: false,
    });

    this.em.persist(refreshToken);
    await this.em.flush();

    return rawToken;
  }

  async rotateRefreshToken(
    rawToken: string,
  ): Promise<{ user: User; newRefreshToken: string }> {
    const tokenHash = this.hashToken(rawToken);
    const tokenEntity = await this.em.findOne(
      RefreshToken,
      { tokenHash },
      { populate: ['user'] },
    );

    if (!tokenEntity) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (tokenEntity.isRevoked) {
      // Possible token reuse attack detected! Revoke all tokens for this user.
      await this.revokeAllForUser(tokenEntity.user.id);
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (tokenEntity.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const newRawToken = crypto.randomBytes(40).toString('hex');
    const newTokenHash = this.hashToken(newRawToken);
    const ttlMs = this.getRefreshTokenTtlMs();
    const expiresAt = new Date(Date.now() + ttlMs);

    tokenEntity.isRevoked = true;
    tokenEntity.replacedByTokenHash = newTokenHash;

    const newRefreshToken = this.em.create(RefreshToken, {
      user: tokenEntity.user,
      tokenHash: newTokenHash,
      expiresAt,
      isRevoked: false,
    });

    this.em.persist(newRefreshToken);
    await this.em.flush();

    return {
      user: tokenEntity.user,
      newRefreshToken: newRawToken,
    };
  }

  async revokeRefreshToken(rawToken: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    const tokenEntity = await this.em.findOne(RefreshToken, { tokenHash });
    if (tokenEntity) {
      tokenEntity.isRevoked = true;
      await this.em.flush();
    }
  }

  async revokeAllForUser(userId: number): Promise<void> {
    const tokens = await this.em.find(RefreshToken, {
      user: userId,
      isRevoked: false,
    });
    for (const token of tokens) {
      token.isRevoked = true;
    }
    await this.em.flush();
  }
}
