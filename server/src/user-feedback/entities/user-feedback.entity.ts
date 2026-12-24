import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { FeedbackType } from '../enums/feedbackType.enum';

/** Feedback about StepLadder itself, sent from the app. Not the feedback on a graded submission. */
@Entity()
export class UserFeedback {
  @PrimaryKey()
  id!: number;

  @Index()
  @Enum(() => FeedbackType)
  type!: FeedbackType;

  // Plain text, as typed
  @Property({ type: 'text' })
  message!: string;

  // Null once the account is deleted; the feedback stays
  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  user?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
