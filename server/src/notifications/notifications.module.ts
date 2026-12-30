import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { EventNotificationsService } from './event-notifications.service';
import { InAppNotificationsService } from './in-app-notifications.service';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';

/**
 * Notifications, in the app and by email, and each user's settings for them. The scheduled
 * ones run as platform jobs (./jobs), which JobsModule lists.
 */
@Module({
  imports: [MailModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    InAppNotificationsService,
    EventNotificationsService,
  ],
  exports: [
    NotificationsService,
    InAppNotificationsService,
    EventNotificationsService,
    MailModule,
  ],
})
export class NotificationsModule {}
