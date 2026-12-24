import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { FailFastQueue } from '../submissions/failFastQueue';
import type { EmailMessage } from './emailMessage';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';

export const EMAIL_QUEUE = 'email';

/**
 * Sends email. Callers hand over a message and move on: it goes into a Redis queue and
 * EmailWorker sends it in the background, retrying if the mail server is down. So a slow
 * or broken mail server never slows down or fails the request that sent the email.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  readonly queue: FailFastQueue<EmailMessage>;

  constructor() {
    this.queue = new FailFastQueue<EmailMessage>(EMAIL_QUEUE, {
      connection: {
        ...getRedisConnection(),
        // Fail fast when Redis is down rather than holding the request
        enableOfflineQueue: false,
      },
      prefix: getQueuePrefix(),
      defaultJobOptions: {
        // About 1 + 2 + 4 + 8 + 16 minutes between tries, so a short outage loses nothing
        attempts: 6,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
    // Without this listener, a dropped connection crashes the process
    this.queue.on('error', (err) =>
      this.logger.error('Email queue error', stackOf(err)),
    );
  }

  /**
   * Queues an email. Never throws: an email that can't be queued is logged, and the
   * person can ask for it again (resend verification, forgot password).
   * Returns whether it was queued.
   */
  async send(message: EmailMessage): Promise<boolean> {
    try {
      await this.queue.add(message.template, message);
      return true;
    } catch (err) {
      this.logger.error(
        `Could not queue the ${message.template} email`,
        stackOf(err),
      );
      return false;
    }
  }

  async sendMany(messages: EmailMessage[]): Promise<number> {
    if (messages.length === 0) return 0;
    try {
      await this.queue.addBulk(
        messages.map((message) => ({ name: message.template, data: message })),
      );
      return messages.length;
    } catch (err) {
      this.logger.error(
        `Could not queue ${messages.length} email(s)`,
        stackOf(err),
      );
      return 0;
    }
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
