import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { NotificationType } from '../notificationTypes';

/**
 * A user's choices for one notification. No row, or null, means they never changed it, so
 * the notification's default applies (NOTIFICATION_TYPES).
 */
@Entity()
@Unique({ properties: ['user', 'type'] })
export class NotificationPreference {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Enum(() => NotificationType)
  type!: NotificationType;

  @Property({ type: 'boolean', nullable: true })
  emailEnabled?: boolean | null;

  @Property({ type: 'boolean', nullable: true })
  inAppEnabled?: boolean | null;

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date & Opt = new Date();
}
