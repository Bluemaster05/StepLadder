import { Collection, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import { GradingType } from '../../grading-type/entities/grading-type.entity';
import { SubmissionType } from '../../submission-type/entities/submission-type.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../enums/stepContentType.enum';

@Entity()
export class Step {
  @PrimaryKey()
  id!: number;

  @Enum(() => StepContentTypeEnum)
  contentType?: StepContentTypeEnum = StepContentTypeEnum.RICH_TEXT;

  @Property({ type: 'text', nullable: true })
  step_html?: string;

  @Property()
  points!: number;

  @Property({ type: 'integer', nullable: true })
  max_attempts?: number | null;

  @Property({ type: 'int', nullable: true })
  min_score?: number | null;

  @Property()
  order!: number;

  @Property({ nullable: true })
  gradingFileName?: string;

  @Enum(() => StepCompletionCriterionEnum)
  completionCriterion: StepCompletionCriterionEnum =
    StepCompletionCriterionEnum.MANUAL_CHECKOFF;

  @Property({ type: 'int', nullable: true })
  unlockedAttempts?: number;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  @ManyToOne(() => SubmissionType)
  submissionType!: Rel<SubmissionType>;

  @ManyToOne(() => GradingType)
  gradingType!: Rel<GradingType>;

  // Grading environment for autograded steps; null means the app-wide default.
  // Serialized as just the id: steps go to students and TAs, configs are for teachers.
  @ManyToOne(() => GraderConfig, {
    nullable: true,
    deleteRule: 'set null',
    serializer: (config?: GraderConfig | null) => config?.id ?? null,
  })
  graderConfig?: Rel<GraderConfig> | null;

  @ManyToOne(() => Assignment)
  assignment!: Rel<Assignment>;

  @OneToMany(() => Solution, (solution) => solution.step)
  solutions = new Collection<Solution>(this);
}
