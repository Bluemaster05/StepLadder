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
 * A grade the teacher set for a student's whole assignment. It replaces the sum of the step
 * grades, which is still worked out from the steps, so removing this brings it back.
 */
@Entity()
@Unique({ properties: ['assignment', 'user'] })
export class AssignmentGradeOverride {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Assignment, { deleteRule: 'cascade' })
  assignment!: Rel<Assignment>;

  /** The student. */
  @Index()
  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Property({ type: 'integer' })
  grade!: number;

  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  overriddenBy?: Rel<User> | null;

  @Property({ type: 'datetime' })
  overriddenAt!: Date;
}
