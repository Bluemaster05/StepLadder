import {
  Entity,
  Index,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';

/**
 * How busy an API process and its machine were over about a minute, to tell "the server
 * was overloaded" from "this endpoint is slow". Old rows go with the platform's log
 * retention (prune-old-logs).
 */
@Entity()
@Index({ properties: ['createdAt'] })
export class ServerSample {
  @PrimaryKey()
  id!: number;

  @Property({ type: 'datetime' })
  createdAt!: Date;

  // hostname:pid of the API process that took it
  @Property({ type: 'text' })
  processId!: string;

  // The whole machine, grading containers included
  @Property({ type: 'double' })
  cpuPercent!: number;

  @Property({ type: 'double' })
  memoryPercent!: number;

  // How late the event loop ran: high means JavaScript was blocking every request
  @Property({ type: 'double' })
  eventLoopDelayMs!: number;

  // A trivial query's round trip, including waiting for a free connection
  @Property({ type: 'double' })
  dbPingMs!: number;

  @Property({ type: 'integer' })
  gradingRunning!: number;

  @Property({ type: 'integer' })
  gradingQueued!: number;
}
