import { type Rel } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Course } from './course.entity';
import { User } from '../../users/entities/user.entity';

/**
 * When a user last opened a course, to list their courses most recent first. Kept apart from
 * memberships because a course's teacher has none. Goes away with the course or the user, so
 * a visit never stops either from being deleted.
 */
@Entity()
@Unique({ properties: ['user', 'course'] })
export class CourseVisit {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @ManyToOne(() => Course, { deleteRule: 'cascade' })
  course!: Rel<Course>;

  @Property({ type: 'datetime' })
  visitedAt!: Date;
}
