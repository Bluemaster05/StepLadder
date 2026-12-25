import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import Redis from 'ioredis';
import {
  getQueuePrefix,
  getRedisConnection,
  REDIS_TIMEOUT_MS,
} from '../submissions/redisConnection';
import { UPLOAD_LINK_TTL_MS, type UploadLink } from './uploadLinks';
import { stackOf } from '../logging/stackOf';

/** Records which upload links were used, so each works once. */
@Injectable()
export class UploadLinksService implements OnModuleDestroy {
  private readonly logger = new Logger(UploadLinksService.name);
  private redis: Redis | null = null;

  private connection(): Redis {
    this.redis ??= new Redis({
      ...getRedisConnection(),
      // Otherwise an upload waits for as long as Redis is down
      commandTimeout: REDIS_TIMEOUT_MS,
    });
    return this.redis;
  }

  /** Redis's answer, or a 503 while it is down: links can't be checked without it. */
  private async ask<T>(command: (redis: Redis) => Promise<T>): Promise<T> {
    try {
      return await command(this.connection());
    } catch (err) {
      this.logger.error('Could not check an upload link', stackOf(err));
      throw new ServiceUnavailableException(
        'Upload links cannot be verified right now. Try again in a moment.',
      );
    }
  }

  private key(link: UploadLink): string {
    return `${getQueuePrefix()}:agent-upload:${link.nonce}`;
  }

  async isUsed(link: UploadLink): Promise<boolean> {
    const found = await this.ask((redis) => redis.exists(this.key(link)));
    return found === 1;
  }

  /** Mark the link used; false when it already was (a second upload racing the first). */
  async consume(link: UploadLink): Promise<boolean> {
    const reply = await this.ask((redis) =>
      redis.set(this.key(link), '1', 'PX', UPLOAD_LINK_TTL_MS, 'NX'),
    );
    return reply === 'OK';
  }

  async onModuleDestroy() {
    const redis = this.redis;
    this.redis = null;
    await redis?.quit().catch(() => undefined);
  }
}
