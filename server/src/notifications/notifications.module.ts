import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';

/**
 * Notification emails and each user's settings for them. The scheduled ones run as
 * platform jobs (./jobs), which JobsModule lists.
 */
@Module({
  imports: [MailModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService, MailModule],
})
export class NotificationsModule {}
