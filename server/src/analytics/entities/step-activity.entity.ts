import type { Opt, Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Step } from '../../steps/entities/step.entity';
import { User } from '../../users/entities/user.entity';

/**
 * How long a student has had a step open and been active on it. One row per student and step
 * that the client's heartbeat adds to, so it stays small however long they work. There is no
 * record of what they did or when, only totals.
 */
@Entity()
@Unique({ properties: ['user', 'step'] })
export class StepActivity {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Index()
  @ManyToOne(() => Step, { deleteRule: 'cascade' })
  step!: Rel<Step>;

  /** Time spent before the step was complete. */
  @Property({ type: 'integer', default: 0 })
  activeSeconds: number & Opt = 0;

  /** Time spent after it was complete, e.g. looking back at the instructions. */
  @Property({ type: 'integer', default: 0 })
  reviewSeconds: number & Opt = 0;

  /** Sittings: a new one starts after half an hour away. */
  @Property({ type: 'integer', default: 1 })
  visits: number & Opt = 1;

  @Property({ type: 'datetime' })
  firstOpenedAt!: Date;

  @Property({ type: 'datetime' })
  lastActiveAt!: Date;
}
