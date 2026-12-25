import type { Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { User } from '../../users/entities/user.entity';

/**
 * A per-student due date the teacher set for an assignment (e.g. an extension).
 * Removing this row returns the student to the assignment's class due date.
 */
@Entity()
@Unique({ properties: ['assignment', 'user'] })
export class AssignmentDueDateOverride {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Assignment, { deleteRule: 'cascade' })
  assignment!: Rel<Assignment>;

  /** The student. */
  @Index()
  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Property({ type: 'datetime' })
  dueDate!: Date;

  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  overriddenBy?: Rel<User> | null;

  @Property({ type: 'datetime' })
  overriddenAt!: Date;
}
