import { OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { JobRunStatusEnum } from '../enums/jobRunStatus.enum';
import { JobRunTriggerEnum } from '../enums/jobRunTrigger.enum';

/** One run of a platform job. Deleted with the logs once older than the log retention. */
@Entity()
@Index({ properties: ['jobKey', 'startedAt'] })
export class JobRun {
  [OptionalProps]?: 'status' | 'startedAt';

  @PrimaryKey()
  id!: number;

  // PlatformJob.key. Not a foreign key, so runs of a job that was removed stay readable
  @Property({ type: 'text' })
  jobKey!: string;

  @Enum(() => JobRunTriggerEnum)
  trigger!: JobRunTriggerEnum;

  // The admin who pressed Run now
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  triggeredBy?: Rel<User> | null;

  // Kept as it was at the time, so the row still says who it was after the user is deleted
  @Property({ nullable: true, type: 'text' })
  triggeredByEmail?: string | null;

  @Enum({ items: () => JobRunStatusEnum, default: JobRunStatusEnum.RUNNING })
  status: JobRunStatusEnum = JobRunStatusEnum.RUNNING;

  @Property({ type: 'datetime' })
  startedAt: Date = new Date();

  @Property({ type: 'datetime', nullable: true })
  finishedAt?: Date | null;

  // What the job reports it did, e.g. { appLogs: 12, requestLogs: 40 }
  @Property({ type: 'json', nullable: true })
  result?: Record<string, number> | null;

  @Property({ nullable: true, type: 'text' })
  error?: string | null;

  // hostname:pid of the API process that ran it
  @Property({ type: 'text' })
  processId!: string;
}
