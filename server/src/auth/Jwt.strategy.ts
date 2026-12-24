import { ConfigService } from '@nestjs/config';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { readCookie } from '../common/functions/readCookie';
import { User } from '../users/entities/user.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly configService: ConfigService,
    private readonly em: EntityManager,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) => readCookie(req, 'access_token') ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /**
   * The account as it is now, not as the token says: a deleted account or a removed role
   * stops working at once instead of when the token expires.
   */
  async validate(payload: { sub: number }): Promise<JwtPayload> {
    // A fork, so this partly loaded user doesn't stand in for the full one later on
    const user = await this.em
      .fork()
      .findOne(User, { id: payload.sub }, { fields: ['id', 'email', 'roles'] });
    if (!user) {
      throw new UnauthorizedException();
    }
    return { id: user.id, email: user.email, roles: [...user.roles] };
  }
}
