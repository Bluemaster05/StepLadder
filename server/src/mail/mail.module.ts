import { Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { EmailWorker } from './email.worker';
import { MailSettingsService } from './mail-settings.service';
import { AdminEmailController } from './admin-email.controller';

/**
 * Outgoing email: MailService queues messages, EmailWorker sends them with the settings
 * from the admin Email page (MailSettingsService). Import this module and inject
 * MailService to send one. See docs/Email.md.
 */
@Module({
  controllers: [AdminEmailController],
  providers: [MailService, EmailWorker, MailSettingsService],
  exports: [MailService, MailSettingsService],
})
export class MailModule {}
