import { OptionalProps } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { LogLevelEnum } from '../enums/logLevel.enum';
import { LogSourceEnum } from '../enums/logSource.enum';

/**
 * A warning or error the API or a grading worker logged. Linked to the request it
 * happened in, and to the grading run when a worker logged it. The links are plain
 * ids, not foreign keys, so a log outlives the request, run or submission it is about.
 */
@Entity()
@Index({ properties: ['createdAt'] })
@Index({ properties: ['requestId'] })
@Index({ properties: ['gradingRunId'] })
export class AppLog {
  [OptionalProps]?: 'createdAt';

  @PrimaryKey()
  id!: number;

  @Property({ type: 'datetime' })
  createdAt: Date = new Date();

  @Enum(() => LogLevelEnum)
  level!: LogLevelEnum;

  @Enum(() => LogSourceEnum)
  source!: LogSourceEnum;

  // The Nest logger context, usually the class that logged it
  @Property({ nullable: true, type: 'text' })
  context?: string | null;

  @Property({ type: 'text' })
  message!: string;

  @Property({ nullable: true, type: 'text' })
  stack?: string | null;

  // Anything else passed to the logger, plus the request line when there was one
  @Property({ type: 'json', nullable: true })
  meta?: Record<string, unknown> | null;

  @Property({ nullable: true, type: 'text' })
  requestId?: string | null;

  @Property({ nullable: true, type: 'integer' })
  gradingRunId?: number | null;

  @Property({ nullable: true, type: 'integer' })
  submissionId?: number | null;

  // hostname:pid of the process that logged it
  @Property({ type: 'text' })
  processId!: string;
}
