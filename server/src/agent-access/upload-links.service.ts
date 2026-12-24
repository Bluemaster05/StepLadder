import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import {
  getQueuePrefix,
  getRedisConnection,
  REDIS_TIMEOUT_MS,
} from '../submissions/redisConnection';
import { UPLOAD_LINK_TTL_MS, type UploadLink } from './uploadLinks';

/** Records which upload links were used, so each works once. */
@Injectable()
export class UploadLinksService implements OnModuleDestroy {
  private redis: Redis | null = null;

  private connection(): Redis {
    this.redis ??= new Redis({
      ...getRedisConnection(),
      // Otherwise an upload waits for as long as Redis is down
      commandTimeout: REDIS_TIMEOUT_MS,
    });
    return this.redis;
  }

  private key(link: UploadLink): string {
    return `${getQueuePrefix()}:agent-upload:${link.nonce}`;
  }

  async isUsed(link: UploadLink): Promise<boolean> {
    return (await this.connection().exists(this.key(link))) === 1;
  }

  /** Mark the link used; false when it already was (a second upload racing the first). */
  async consume(link: UploadLink): Promise<boolean> {
    const reply = await this.connection().set(
      this.key(link),
      '1',
      'PX',
      UPLOAD_LINK_TTL_MS,
      'NX',
    );
    return reply === 'OK';
  }

  async onModuleDestroy() {
    const redis = this.redis;
    this.redis = null;
    await redis?.quit().catch(() => undefined);
  }
}
