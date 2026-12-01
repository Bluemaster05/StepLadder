import { OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';

/**
 * A personal access token a teacher gives their coding agent, for the agent endpoints
 * (the MCP server and upload links). Only its hash is kept: the token is shown once.
 * It reaches the teacher's playground labs and nothing else.
 */
@Entity()
@Index({ properties: ['owner'] })
export class ApiToken {
  [OptionalProps]?: 'createdAt' | 'lastUsedAt' | 'revokedAt';

  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  owner!: Rel<User>;

  /** What the teacher called it, e.g. "Claude Code on my laptop". */
  @Property({ type: 'text' })
  name!: string;

  /** The token's first characters, shown so a teacher can tell their tokens apart. */
  @Property({ type: 'text' })
  prefix!: string;

  /** SHA-256 of the whole token, hex. */
  @Property({ type: 'text', unique: true })
  tokenHash!: string;

  @Property({ type: 'datetime' })
  createdAt: Date = new Date();

  @Property({ type: 'datetime' })
  expiresAt!: Date;

  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date | null;

  @Property({ type: 'datetime', nullable: true })
  revokedAt?: Date | null;
}
