import { OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { Lab } from '../../labs/entities/lab.entity';
import { ApiToken } from './api-token.entity';

/**
 * One MCP tool call a teacher's coding agent made, so the teacher can watch what their
 * agent does in a lab. Arguments and results are kept shortened. Old rows go with the
 * platform's log retention (prune-old-logs).
 */
@Entity()
@Index({ properties: ['lab', 'id'] })
@Index({ properties: ['createdAt'] })
export class AgentToolCall {
  [OptionalProps]?: 'createdAt' | 'ok' | 'result' | 'durationMs';

  @PrimaryKey()
  id!: number;

  @Index()
  @ManyToOne(() => User, { deleteRule: 'cascade' })
  owner!: Rel<User>;

  /** The token that made the call; null once the token row is gone. */
  @ManyToOne(() => ApiToken, { nullable: true, deleteRule: 'set null' })
  token?: Rel<ApiToken> | null;

  /** The token's name when the call was made. */
  @Property({ type: 'text' })
  tokenName!: string;

  /** The lab the call was about, when it was about one. */
  @ManyToOne(() => Lab, { nullable: true, deleteRule: 'cascade' })
  lab?: Rel<Lab> | null;

  @Property({ type: 'text' })
  tool!: string;

  /** The arguments, with long text shortened. */
  @Property({ type: 'json', nullable: true })
  args?: unknown;

  /** Null while the call is still going. */
  @Property({ type: 'boolean', nullable: true })
  ok?: boolean | null;

  /** The start of what the tool sent back (or its error), as the agent saw it. */
  @Property({ type: 'text', nullable: true })
  result?: string | null;

  @Property({ type: 'integer', nullable: true })
  durationMs?: number | null;

  @Property({ type: 'datetime' })
  createdAt: Date = new Date();
}
