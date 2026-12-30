import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import { User } from '../users/entities/user.entity';
import { hashPassword, verifyPassword } from '../common/functions/passwordHash';
import { RefreshTokensService } from './refresh-tokens.service';

@Injectable()
export class AuthService {
  // Checked against when the email is unknown, so a miss takes as long as a wrong
  // password. Hashed once, on first use.
  private dummyHash?: Promise<string>;

  constructor(
    private readonly userService: UsersService,
    private readonly jwtService: JwtService,
    private readonly refreshTokensService: RefreshTokensService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.userService.findByEmail(email);
    if (user) {
      const passwordValid = await verifyPassword(user.hashedPassword, password);
      if (passwordValid) {
        return user;
      }
      throw new UnauthorizedException('Invalid credentials');
    }
    // Not kept when it fails, or every unknown email would fail from then on
    this.dummyHash ??= hashPassword('dummy_password').catch((err: unknown) => {
      this.dummyHash = undefined;
      throw err;
    });
    await verifyPassword(await this.dummyHash, password);
    throw new UnauthorizedException('Invalid credentials');
  }

  generateAccessToken(user: User) {
    const payload = {
      sub: user.id,
      email: user.email,
      roles: user.roles,
    };
    return this.jwtService.sign(payload);
  }

  login(user: User) {
    return this.generateAccessToken(user);
  }

  async createRefreshToken(user: User) {
    return this.refreshTokensService.createRefreshToken(user);
  }

  async refresh(refreshToken: string) {
    const { user, newRefreshToken } =
      await this.refreshTokensService.rotateRefreshToken(refreshToken);
    const accessToken = this.generateAccessToken(user);
    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async revokeRefreshToken(refreshToken: string) {
    return this.refreshTokensService.revokeRefreshToken(refreshToken);
  }
}
