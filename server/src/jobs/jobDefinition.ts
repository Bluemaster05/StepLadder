import { EntityManager } from '@mikro-orm/core';

/** Injection token for the list of every JobDefinition. */
export const JOB_DEFINITIONS = Symbol('JOB_DEFINITIONS');

/**
 * A platform job: background work the API runs on a schedule, such as deleting old
 * logs. To add one, write a provider that implements this and list it in JobsModule.
 */
export interface JobDefinition {
  /** Stable id, stored in the database. Never rename it. */
  readonly key: string;
  readonly name: string;
  readonly description: string;
  /** How often it runs until an admin changes it. */
  readonly defaultEveryMinutes: number;
  /**
   * A cron schedule to start with instead, e.g. "0 7 * * *" for 7 AM daily, in
   * `defaultTimezone` (UTC when unset). Admins can change it on the Jobs page.
   */
  readonly defaultCron?: string;
  readonly defaultTimezone?: string;
  /** Does the work and says what it did, e.g. { appLogs: 12 }. Throw to fail the run. */
  run(em: EntityManager): Promise<Record<string, number>>;
}
