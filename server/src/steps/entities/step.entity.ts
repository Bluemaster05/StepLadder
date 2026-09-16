import { Collection } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { GradingType } from '../../grading-type/entities/grading-type.entity';
import { SubmissionType } from '../../submission-type/entities/submission-type.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';

@Entity()
export class Step {
  @PrimaryKey()
  id!: number;

  @Property({ type: 'text', nullable: true })
  step_html?: string;

  @Property()
  points!: number;

  @Property()
  max_attempts!: number;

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
  submissionType!: SubmissionType;

  @ManyToOne(() => GradingType)
  gradingType!: GradingType;

  @ManyToOne(() => Assignment)
  assignment!: Assignment;

  @OneToMany(() => Solution, (solution) => solution.step)
  solutions = new Collection<Solution>(this);
}
