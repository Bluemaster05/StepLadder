import type { Opt, Rel } from '@mikro-orm/core';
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

  // Waiting for the step's grader to pass the grader check, so its attempt isn't counted in
  // Solution.attempts yet (see attemptHold.ts)
  @Property({ default: false })
  isOnHold: boolean & Opt = false;

  // When the current autograde job joined the queue (reset on re-run). In the future while
  // the step's grading delay holds it back.
  @Property({ nullable: true, type: 'datetime' })
  gradingQueuedAt?: Date | null;

  // When a worker started running the grader.
  @Property({ nullable: true, type: 'datetime' })
  gradingStartedAt?: Date | null;

  // When the submission reached GRADED or ERROR.
  @Property({ nullable: true, type: 'datetime' })
  gradingFinishedAt?: Date | null;

  // Who manually graded or checked off the submission (null for autograded)
  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  gradedBy?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  // Newest first with the grade, so the grader queue reads a solution's latest attempt from
  // the index instead of the row, which holds the whole answer and feedback
  @Index({
    name: 'submission_solution_latest_index',
    expression:
      'create index "submission_solution_latest_index" on "submission" ("solution_id", "created_at" desc, "id" desc) include ("grade", "status")',
  })
  @ManyToOne(() => Solution)
  solution!: Rel<Solution>;
}
