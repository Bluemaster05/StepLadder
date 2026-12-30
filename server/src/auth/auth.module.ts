import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UsersModule } from '../users/users.module';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './Jwt.strategy';
import { RefreshTokensModule } from './refresh-tokens.module';
import { AccountEmailsModule } from './account-emails.module';
import { AccountService } from './account.service';
import { SignUpModule } from '../sign-up/sign-up.module';
import { AuthLimitsService } from './auth-limits.service';

@Module({
  imports: [
    UsersModule,
    RefreshTokensModule,
    AccountEmailsModule,
    SignUpModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get('JWT_EXPIRATION', '30m') },
      }),
    }),
  ],
  providers: [AuthService, AccountService, AuthLimitsService, JwtStrategy],
  controllers: [AuthController],
  exports: [AuthService, RefreshTokensModule],
})
export class AuthModule {}
