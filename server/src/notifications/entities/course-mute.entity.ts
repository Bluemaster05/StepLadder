import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Course } from '../../courses/entities/course.entity';
import { User } from '../../users/entities/user.entity';

/**
 * A user who muted a course: they don't get its notifications that are `mutedWithCourse`
 * (NOTIFICATION_TYPES). Kept apart from memberships because a course's teacher has none.
 */
@Entity()
@Unique({ properties: ['user', 'course'] })
export class CourseMute {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @ManyToOne(() => Course, { deleteRule: 'cascade' })
  course!: Rel<Course>;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
