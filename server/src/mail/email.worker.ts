import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import type { EmailMessage } from './emailMessage';
import { EMAIL_QUEUE } from './mail.service';
import { renderEmail } from './templates';
import {
  createMailTransport,
  type MailTransport,
  type MailTransportSettings,
} from './mailConfig';
import { MailSettingsService } from './mail-settings.service';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';

/**
 * Sends the queued emails, in the API process, with the settings saved on the admin Email
 * page. A job that throws is retried later with backoff (see MailService), so a mail
 * server that is briefly down loses nothing.
 */
@Injectable()
export class EmailWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmailWorker.name);
  private worker?: Worker<EmailMessage>;
  // Reused between emails until the settings change
  private transport: { key: string; transport: MailTransport } | null = null;

  constructor(private readonly mailSettings: MailSettingsService) {}

  onApplicationBootstrap() {
    // EMAIL_WORKER=off leaves sending to other API processes
    if (process.env.EMAIL_WORKER === 'off') {
      return;
    }
    this.worker = new Worker<EmailMessage>(
      EMAIL_QUEUE,
      (job) => this.deliver(job),
      {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
        concurrency: 5,
      },
    );
    this.worker.on('error', (err) =>
      this.logger.error('Email worker error', stackOf(err)),
    );
    this.worker.on('failed', (job, err) => {
      if (!job) return;
      const final = job.attemptsMade >= (job.opts.attempts ?? 1);
      this.logger[final ? 'error' : 'warn'](
        `${final ? 'Gave up sending' : 'Could not send'} the ${job.data.template} email (try ${job.attemptsMade})`,
        stackOf(err),
      );
    });
  }

  /** Renders and sends one message. */
  async deliver(job: Pick<Job<EmailMessage>, 'data'>): Promise<void> {
    const message = job.data;
    const settings = await this.mailSettings.resolve();
    const { subject, html, text } = await renderEmail(message, {
      timeZone: settings.timeZone,
    });
    const transport = this.transportFor(settings);
    if (!transport) {
      // The body holds sign-in links, so it is only logged outside production, where
      // the logs are visible to admins on the Logs page
      const body = process.env.NODE_ENV === 'production' ? '' : `\n${text}`;
      this.logger.log(
        `Email not sent (no mail server set on the Email page) to ${message.to}: "${subject}"${body}`,
      );
      return;
    }
    await transport.sendMail({
      from: settings.from,
      to: message.to,
      subject,
      html,
      text,
    });
  }

  private transportFor(settings: MailTransportSettings): MailTransport | null {
    const key = JSON.stringify([
      settings.graph,
      settings.host,
      settings.port,
      settings.secure,
      settings.user,
      settings.pass,
    ]);
    if (this.transport?.key === key) return this.transport.transport;
    this.transport?.transport.close();
    const transport = createMailTransport(settings);
    this.transport = transport ? { key, transport } : null;
    return transport;
  }

  async onModuleDestroy() {
    await this.worker?.close();
    this.transport?.transport.close();
  }
}
