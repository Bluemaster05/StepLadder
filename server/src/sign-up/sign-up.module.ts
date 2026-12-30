import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { SignUpDomainsController } from './sign-up-domains.controller';
import { SignUpDomainsService } from './sign-up-domains.service';

@Module({
  imports: [MailModule],
  controllers: [SignUpDomainsController],
  providers: [SignUpDomainsService],
  exports: [SignUpDomainsService],
})
export class SignUpModule {}
