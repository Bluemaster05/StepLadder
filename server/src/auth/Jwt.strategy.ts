import { ConfigService } from '@nestjs/config';
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { readCookie } from '../common/functions/readCookie';
import { isRole } from '../users/enums/role.enum';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) => readCookie(req, 'access_token') ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  validate(payload: {
    sub: number;
    email: string;
    roles?: unknown;
    role?: unknown;
  }): JwtPayload {
    // Tokens issued before accounts could have several roles carry a single `role`
    const claimed = Array.isArray(payload.roles)
      ? payload.roles
      : [payload.role];
    return {
      id: payload.sub,
      email: payload.email,
      roles: claimed.filter(isRole),
    };
  }
}
