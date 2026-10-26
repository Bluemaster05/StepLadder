import { Module } from '@nestjs/common';
import { RefreshTokensService } from './refresh-tokens.service';

// Its own module so UsersModule can revoke sessions without importing AuthModule,
// which already imports UsersModule
@Module({
  providers: [RefreshTokensService],
  exports: [RefreshTokensService],
})
export class RefreshTokensModule {}
