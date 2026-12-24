import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { CourseMembershipRole } from '../enums/course-membership-role.enum';
import { Course } from './course.entity';
import { User } from '../../users/entities/user.entity';

@Entity()
@Unique({ properties: ['course', 'user'] })
export class CourseMembership {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Course)
  course!: Rel<Course>;

  @Index()
  @ManyToOne(() => User)
  user!: Rel<User>;

  @Enum(() => CourseMembershipRole)
  role: CourseMembershipRole = CourseMembershipRole.STUDENT;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date & Opt = new Date();
}
