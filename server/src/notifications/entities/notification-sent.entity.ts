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
import { User } from '../../users/entities/user.entity';
import { NotificationType } from '../notificationTypes';

/**
 * A notification that goes out once, so the next run of its job (or a regrade) doesn't send
 * it again.
 * `key` names what it was about, e.g. "assignment:12:<due date>" or "digest:2026-12-21".
 */
@Entity()
@Unique({ properties: ['user', 'type', 'key'] })
export class NotificationSent {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Enum(() => NotificationType)
  type!: NotificationType;

  @Property({ length: 100 })
  key!: string;

  @Index()
  @Property({ onCreate: () => new Date() })
  sentAt: Date & Opt = new Date();
}
