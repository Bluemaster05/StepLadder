import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { RefreshTokensModule } from '../auth/refresh-tokens.module';
import { AccountEmailsModule } from '../auth/account-emails.module';

@Module({
  imports: [RefreshTokensModule, AccountEmailsModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
