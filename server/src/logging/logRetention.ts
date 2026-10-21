import { EntityManager } from '@mikro-orm/core';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { AppLog } from './entities/app-log.entity';
import { RequestLog } from './entities/request-log.entity';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Delete app logs and request log rows older than the platform's retention. */
export async function pruneOldLogs(
  em: EntityManager,
  now = new Date(),
): Promise<{ appLogs: number; requestLogs: number }> {
  const { logRetentionDays } = await getPlatformSettings(em);
  const cutoff = new Date(now.getTime() - logRetentionDays * DAY_MS);
  const appLogs = await em.nativeDelete(AppLog, { createdAt: { $lt: cutoff } });
  const requestLogs = await em.nativeDelete(RequestLog, {
    createdAt: { $lt: cutoff },
  });
  return { appLogs, requestLogs };
}
