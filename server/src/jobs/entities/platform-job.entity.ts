import { OptionalProps } from '@mikro-orm/core';
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';

/**
 * A platform job's schedule and whether it is running. One row per JobDefinition,
 * created at startup. Every API process checks these rows each minute, and a process
 * claims a job by setting runningSince, so a job never runs twice at once.
 */
@Entity()
export class PlatformJob {
  [OptionalProps]?:
    | 'enabled'
    | 'cron'
    | 'timezone'
    | 'runningSince'
    | 'heartbeatAt'
    | 'updatedAt';

  // JobDefinition.key
  @PrimaryKey({ type: 'text' })
  key!: string;

  // Whether it runs on its schedule. It can still be run by hand while off
  @Property({ type: 'boolean', default: true })
  enabled: boolean = true;

  // How often it runs when cron is null. Kept while a cron schedule is set, so switching back restores it
  @Property({ type: 'integer' })
  everyMinutes!: number;

  // A 5-field cron expression; when set, the job runs at these times instead of every everyMinutes
  @Property({ type: 'text', nullable: true })
  cron?: string | null = null;

  // IANA timezone the cron times are in, e.g. America/Chicago
  @Property({ type: 'text', nullable: true })
  timezone?: string | null = null;

  // When it next runs on its schedule
  @Property({ type: 'datetime' })
  nextRunAt!: Date;

  // When the run in progress started; null when it isn't running
  @Property({ type: 'datetime', nullable: true })
  runningSince?: Date | null = null;

  // Refreshed every minute while it runs. A claim whose heartbeat stops is released
  @Property({ type: 'datetime', nullable: true })
  heartbeatAt?: Date | null = null;

  @Property({ type: 'datetime', onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
