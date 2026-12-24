import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { RefreshToken } from '../../auth/entities/refresh-token.entity';
import { JobDefinition } from '../jobDefinition';

/**
 * Deletes refresh tokens past their expiry. Every open browser gets a new one each time its
 * access token runs out, and an expired one is refused whether or not its row is there.
 */
@Injectable()
export class PruneExpiredSessionsJob implements JobDefinition {
  readonly key = 'prune-expired-sessions';
  readonly name = 'Delete expired sessions';
  readonly description =
    'Deletes expired sign-in sessions without signing out active users.';
  readonly defaultEveryMinutes = 24 * 60;

  async run(em: EntityManager, now = new Date()) {
    const sessions = await em.nativeDelete(RefreshToken, {
      expiresAt: { $lt: now },
    });
    return { sessions };
  }
}
