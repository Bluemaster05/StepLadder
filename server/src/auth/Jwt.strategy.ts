import { ConfigService } from '@nestjs/config';
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { isRole } from '../users/enums/role.enum';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req) => req?.cookies?.['access_token'] ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow('JWT_SECRET'),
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
