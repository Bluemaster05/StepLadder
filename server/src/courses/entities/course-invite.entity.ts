import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { CourseMembershipRole } from '../enums/course-membership-role.enum';
import { Course } from './course.entity';
import { User } from '../../users/entities/user.entity';

/**
 * An email a teacher added to a course before anyone had an account with it. When an
 * account with this email is created (or signs in), the invite becomes a CourseMembership.
 */
@Entity()
@Unique({ properties: ['course', 'email'] })
export class CourseInvite {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Course, { deleteRule: 'cascade' })
  course!: Rel<Course>;

  // Normalized, like User.email
  @Property({ length: 255, index: true })
  email!: string;

  @Enum(() => CourseMembershipRole)
  role: CourseMembershipRole & Opt = CourseMembershipRole.STUDENT;

  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  invitedBy?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
