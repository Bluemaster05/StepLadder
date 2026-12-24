import { Collection, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { CourseMembership } from './course-membership.entity';
import { Semester } from '../enums/semester.enum';
import { User } from '../../users/entities/user.entity';

@Entity()
export class Course {
  [OptionalProps]?: 'createdAt' | 'updatedAt';

  @PrimaryKey()
  id!: number;

  @Property({ length: 50 })
  title!: string;

  @Property({ unsigned: true, nullable: true })
  sequence_number?: number;

  @Enum({ nullable: true, items: () => Semester })
  semester?: Semester;

  @Property({ unsigned: true, nullable: true })
  year?: number;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  /** When the teacher archived the course; archived courses are left out of course lists */
  @Property({ type: 'datetime', nullable: true })
  archivedAt?: Date | null;

  @OneToMany(() => Assignment, (assignment) => assignment.course)
  assignments = new Collection<Assignment>(this);

  @OneToMany(() => CourseMembership, (membership) => membership.course)
  memberships = new Collection<CourseMembership>(this);

  @Index()
  @ManyToOne(() => User)
  teacher!: Rel<User>;
}
