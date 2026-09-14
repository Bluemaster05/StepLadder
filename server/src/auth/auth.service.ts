import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { User } from '../users/entities/user.entity';
import { RefreshTokensService } from './refresh-tokens.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UsersService,
    private readonly jwtService: JwtService,
    private readonly refreshTokensService: RefreshTokensService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.userService.findByEmail(email);
    const dummyHash = argon2.hash('dummy_password');
    if (user) {
      const passwordValid = await argon2.verify(user.hashedPassword, password);
      if (passwordValid) {
        return user;
      }
      throw new UnauthorizedException('Invalid credentials');
    } else {
      argon2.verify(await dummyHash, password);
      throw new UnauthorizedException('Invalid credentials');
    }
  }

  async generateAccessToken(user: User) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    return this.jwtService.sign(payload);
  }

  async login(user: User) {
    return this.generateAccessToken(user);
  }

  async createRefreshToken(user: User) {
    return this.refreshTokensService.createRefreshToken(user);
  }

  async refresh(refreshToken: string) {
    const { user, newRefreshToken } =
      await this.refreshTokensService.rotateRefreshToken(refreshToken);
    const accessToken = await this.generateAccessToken(user);
    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async revokeRefreshToken(refreshToken: string) {
    return this.refreshTokensService.revokeRefreshToken(refreshToken);
  }
}
