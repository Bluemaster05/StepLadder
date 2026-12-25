import type { Opt, Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { Step } from '../../steps/entities/step.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { Submission } from '../../submissions/entities/submission.entity';
import { User } from '../../users/entities/user.entity';
import { SimilarityFlagSourceEnum } from '../enums/similarityFlagSource.enum';
import { SimilarityFlagStatusEnum } from '../enums/similarityFlagStatus.enum';
import { SimilarityMatchTypeEnum } from '../enums/similarityMatchType.enum';

/**
 * Two students' work on a step that looks alike, or one student's that staff flagged by
 * itself. Pairs that share a student are shown as one group, so five students with the same
 * solution are one thing to review and not ten. For teachers and TAs only.
 */
@Entity()
// A pair is stored once, lower solution first. Flags on one student have no B and can repeat
@Unique({ properties: ['step', 'solutionA', 'solutionB'] })
@Index({ properties: ['step', 'status', 'groupId'] })
export class SimilarityFlag {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Step, { deleteRule: 'cascade' })
  step!: Rel<Step>;

  @Index()
  @ManyToOne(() => Solution, { deleteRule: 'cascade' })
  solutionA!: Rel<Solution>;

  @Index()
  @ManyToOne(() => Solution, { nullable: true, deleteRule: 'cascade' })
  solutionB?: Rel<Solution> | null;

  /** The attempts that were compared. */
  @Index()
  @ManyToOne(() => Submission, { deleteRule: 'cascade' })
  submissionA!: Rel<Submission>;

  @Index()
  @ManyToOne(() => Submission, { nullable: true, deleteRule: 'cascade' })
  submissionB?: Rel<Submission> | null;

  @Enum(() => SimilarityFlagSourceEnum)
  source!: SimilarityFlagSourceEnum;

  @Enum({
    items: () => SimilarityFlagStatusEnum,
    default: SimilarityFlagStatusEnum.OPEN,
  })
  status: SimilarityFlagStatusEnum & Opt = SimilarityFlagStatusEnum.OPEN;

  @Enum(() => SimilarityMatchTypeEnum)
  matchType!: SimilarityMatchTypeEnum;

  /** How much of the shorter submission is in the other, in percent. Null if never scored. */
  @Property({ type: 'integer', nullable: true })
  score?: number | null;

  /** How much of both together is shared, in percent. */
  @Property({ type: 'integer', nullable: true })
  overlap?: number | null;

  @Property({ type: 'integer', default: 0 })
  matchedTokens: number & Opt = 0;

  /**
   * The lowest solution id among the pairs of the same status it is connected to. Null for a
   * flag on one student, which is a group by itself.
   */
  @Property({ type: 'integer', nullable: true })
  groupId?: number | null;

  @Property({ type: 'text', nullable: true })
  note?: string | null;

  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  flaggedBy?: Rel<User> | null;

  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  reviewedBy?: Rel<User> | null;

  @Property({ type: 'datetime', nullable: true })
  reviewedAt?: Date | null;

  @Property({ type: 'datetime', onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();

  @Property({ type: 'datetime', onUpdate: () => new Date() })
  updatedAt: Date & Opt = new Date();
}
