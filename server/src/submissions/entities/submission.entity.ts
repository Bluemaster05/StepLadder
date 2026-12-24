import type { Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Solution } from './solution.entity';
import { User } from '../../users/entities/user.entity';
import { GradingStatusEnum } from '../enums/gradingStatus.enum';

@Entity()
export class Submission {
  @PrimaryKey()
  id!: number;

  @Property({ nullable: true, type: 'text' })
  content?: string;

  @Property({ nullable: true, type: 'integer' })
  grade?: number | null;

  @Property({ type: 'text' })
  feedback_html!: string;

  @Enum(() => GradingStatusEnum)
  status: GradingStatusEnum = GradingStatusEnum.AWAITING_REVIEW;

  // Why grading failed. Only set when status is ERROR.
  @Property({ nullable: true, type: 'text' })
  gradingError?: string | null;

  // When the current autograde job was added to the queue (reset on re-run).
  @Property({ nullable: true, type: 'datetime' })
  gradingQueuedAt?: Date | null;

  // When a worker started running the grader.
  @Property({ nullable: true, type: 'datetime' })
  gradingStartedAt?: Date | null;

  // When the submission reached GRADED or ERROR.
  @Property({ nullable: true, type: 'datetime' })
  gradingFinishedAt?: Date | null;

  // Who manually graded or checked off the submission (null for autograded)
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  gradedBy?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  @Index()
  @ManyToOne(() => Solution)
  solution!: Rel<Solution>;
}
