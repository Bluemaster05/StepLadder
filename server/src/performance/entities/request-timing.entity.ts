import { OptionalProps } from '@mikro-orm/core';
import {
  Entity,
  Index,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';

/**
 * How long one API request took. Kept for every request whatever the request log mode is,
 * so percentiles cover all traffic; it holds no bodies, headers or users, so rows are
 * small. Old rows go with the platform's log retention (prune-old-logs).
 */
@Entity()
@Index({ properties: ['createdAt'] })
export class RequestTiming {
  [OptionalProps]?: 'flagged';

  @PrimaryKey()
  id!: number;

  // When the request arrived
  @Property({ type: 'datetime' })
  createdAt!: Date;

  @Property({ type: 'text' })
  method!: string;

  // The matched route, e.g. /api/submissions/:id. Null when no route matched
  @Property({ type: 'text', nullable: true })
  route?: string | null;

  @Property({ type: 'integer' })
  statusCode!: number;

  @Property({ type: 'integer' })
  durationMs!: number;

  // Time at least one query was running, including waiting for a free connection
  @Property({ type: 'integer' })
  dbMs!: number;

  @Property({ type: 'integer' })
  queryCount!: number;

  // Whether it reached its endpoint's flag limit (EndpointLimit) at the time
  @Property({ type: 'boolean', default: false })
  flagged: boolean = false;
}
