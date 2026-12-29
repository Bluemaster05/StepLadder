import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Course } from '../../courses/entities/course.entity';
import { User } from '../../users/entities/user.entity';
import { NotificationType } from '../notificationTypes';

/**
 * A notification in a user's list in the app. The text is written when it happens
 * (inAppMessages.ts), so it still reads right after the assignment is renamed or deleted.
 */
@Entity()
@Index({ properties: ['user', 'id'] })
@Index({ properties: ['user', 'readAt'] })
export class Notification {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Enum(() => NotificationType)
  type!: NotificationType;

  /** The course it is about, if any */
  @Index()
  @ManyToOne(() => Course, { nullable: true, deleteRule: 'cascade' })
  course?: Rel<Course> | null;

  @Property({ type: 'text' })
  title!: string;

  @Property({ type: 'text', nullable: true })
  body?: string | null;

  /** A due date to show with it, so the browser can write it in the reader's time zone */
  @Property({ type: 'datetime', nullable: true })
  dueAt?: Date | null;

  /** The page it opens, as a path in the client, e.g. /student/courses/1/assignments/3 */
  @Property({ type: 'text', nullable: true })
  link?: string | null;

  @Property({ type: 'datetime', nullable: true })
  readAt?: Date | null;

  @Index()
  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
