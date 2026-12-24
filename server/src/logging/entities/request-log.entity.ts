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
import { type QueryGroup } from '../../performance/queryStats';
import { Role } from '../../users/enums/role.enum';

/**
 * One API request, as the request log recorded it. Which requests are kept depends on
 * the platform's request log mode. Secrets in headers and bodies are already redacted
 * by key (plain-text bodies that aren't JSON have no keys, so they are stored as sent)
 * and bodies are capped.
 */
@Entity()
@Index({ properties: ['createdAt'] })
@Index({ properties: ['statusCode'] })
@Index({ properties: ['user'] })
export class RequestLog {
  [OptionalProps]?: 'errorCount' | 'warnCount';

  @PrimaryKey()
  id!: number;

  // Also sent back as the X-Request-Id header, and stored on the logs it produced
  @Property({ type: 'text', unique: true })
  requestId!: string;

  // When the request arrived
  @Property({ type: 'datetime' })
  createdAt!: Date;

  @Property({ type: 'text' })
  method!: string;

  // Without the query string
  @Property({ type: 'text' })
  path!: string;

  // The matched route, e.g. /api/submissions/:id. Null when no route matched
  @Property({ nullable: true, type: 'text' })
  route?: string | null;

  @Property({ type: 'json', nullable: true })
  query?: Record<string, unknown> | null;

  @Property({ type: 'integer' })
  statusCode!: number;

  @Property({ type: 'integer' })
  durationMs!: number;

  // The endpoint's flag limit (EndpointLimit) it reached, as it was then. Null if it isn't flagged
  @Property({ type: 'integer', nullable: true })
  flaggedOverMs?: number | null;

  // Time at least one query was running, and how many ran. Null on rows from before this was measured
  @Property({ type: 'integer', nullable: true })
  dbMs?: number | null;

  @Property({ type: 'integer', nullable: true })
  queryCount?: number | null;

  // The SQL that took the most time, without its values
  @Property({ type: 'json', nullable: true })
  slowestQueries?: QueryGroup[] | null;

  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  user?: Rel<User> | null;

  // Kept as they were at the time, so the row still says who it was after the user changes or is deleted
  @Property({ nullable: true, type: 'text' })
  userEmail?: string | null;

  @Enum({ items: () => Role, array: true, nullable: true })
  userRoles?: Role[] | null;

  @Property({ nullable: true, type: 'text' })
  ip?: string | null;

  @Property({ nullable: true, type: 'text' })
  userAgent?: string | null;

  @Property({ type: 'json', nullable: true })
  requestHeaders?: Record<string, string> | null;

  @Property({ nullable: true, type: 'text' })
  requestBody?: string | null;

  @Property({ nullable: true, type: 'text' })
  responseBody?: string | null;

  // The exception the request failed with, if it threw one
  @Property({ nullable: true, type: 'text' })
  errorName?: string | null;

  @Property({ nullable: true, type: 'text' })
  errorMessage?: string | null;

  // Errors and warnings logged while it ran (worker logs from jobs it queued come later and aren't counted)
  @Property({ type: 'integer', default: 0 })
  errorCount: number = 0;

  @Property({ type: 'integer', default: 0 })
  warnCount: number = 0;
}
