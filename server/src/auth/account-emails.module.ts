import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { AccountEmailsService } from './account-emails.service';
import { EmailTokensService } from './email-tokens.service';

/**
 * Account emails and their one-time links. Its own module, like RefreshTokensModule, so
 * UsersModule and CoursesModule can use it without importing AuthModule.
 */
@Module({
  imports: [MailModule, NotificationsModule],
  providers: [AccountEmailsService, EmailTokensService],
  exports: [AccountEmailsService, EmailTokensService],
})
export class AccountEmailsModule {}
