import { Collection, type Opt, type Rel } from '@mikro-orm/core';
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
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import type {
  GraderCheck,
  SingleContainerChoice,
} from '../../grader-configs/graderCheck';
import { GradingType } from '../../grading-type/entities/grading-type.entity';
import { SubmissionType } from '../../submission-type/entities/submission-type.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';
import { StepGradePolicyEnum } from '../enums/stepGradePolicy.enum';
import { StepContentTypeEnum } from '../enums/stepContentType.enum';
import { DEFAULT_STEP_MAX_UPLOAD_MB } from '../../grader-configs/graderConfigDefaults';
import { ContentFormatEnum } from '../../common/content/contentFormat';

@Entity()
export class Step {
  @PrimaryKey()
  id!: number;

  @Property({ nullable: true })
  title?: string;

  @Property({ default: false })
  isDraft: boolean & Opt = false;

  @Enum(() => StepContentTypeEnum)
  contentType?: StepContentTypeEnum = StepContentTypeEnum.RICH_TEXT;

  // Instructions are read from the field that matches contentType
  @Property({ type: 'text', nullable: true })
  step_html?: string | null;

  /** Serialized TipTap document, used when contentType is RICH_TEXT. */
  @Property({ type: 'text', nullable: true })
  step_rich_text?: string | null;

  /**
   * Reminders for the teacher and TAs on what to look for when grading, in
   * `gradingNotesFormat`. Hidden from step responses because students get steps too;
   * StepsService adds them for course staff.
   */
  @Property({ type: 'text', nullable: true, hidden: true })
  gradingNotes?: string | null;

  @Enum({
    items: () => ContentFormatEnum,
    default: ContentFormatEnum.RICH_TEXT,
    hidden: true,
  })
  gradingNotesFormat: ContentFormatEnum & Opt = ContentFormatEnum.RICH_TEXT;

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

  // sha256 of the grading file, so steps with the same zip share a grader image
  @Property({ type: 'text', nullable: true, hidden: true })
  gradingFileSha256?: string | null;

  /**
   * Runs once per grading file, with internet, in the unpacked grader (e.g. `npm ci`); the
   * result is built into the step's grader image. Hidden from step responses (students get
   * steps too); teachers read it from GET /grader-image-builds/steps/:id.
   */
  @Property({ type: 'text', nullable: true, hidden: true })
  buildCommand?: string | null;

  /**
   * The grader check this step's grader passed, when it was saved from a lab. With one,
   * submissions are only graded in containers of their own (see stepGraderState).
   */
  @Property({ type: 'json', nullable: true, hidden: true })
  graderCheck?: GraderCheck | null;

  /**
   * Set when the teacher chose to run student code in the grader's container, for a grader
   * that imports it. Submissions are then graded without a grader check, and student code can
   * change its own score. Cleared when a checked grader is saved to the step.
   */
  @Property({ type: 'json', nullable: true, hidden: true })
  singleContainer?: SingleContainerChoice | null;

  @Enum(() => StepCompletionCriterionEnum)
  completionCriterion: StepCompletionCriterionEnum =
    StepCompletionCriterionEnum.MANUAL_CHECKOFF;

  /** Which attempt's grade counts when a student submits more than once. */
  @Enum({
    items: () => StepGradePolicyEnum,
    default: StepGradePolicyEnum.HIGHEST,
  })
  gradePolicy: StepGradePolicyEnum & Opt = StepGradePolicyEnum.HIGHEST;

  @Property({ type: 'int', nullable: true })
  unlockedAttempts?: number;

  /** Largest upload a student may submit, in MB. Held to the platform maximum. */
  @Property({ type: 'integer', default: DEFAULT_STEP_MAX_UPLOAD_MB })
  maxUploadMb: number & Opt = DEFAULT_STEP_MAX_UPLOAD_MB;

  /** How long after submitting a student waits before submitting again. Null means no wait. */
  @Property({ type: 'integer', nullable: true })
  resubmitCooldownMinutes?: number | null;

  /** Autograded steps: how long a submission waits before it is queued. Null means no wait. */
  @Property({ type: 'integer', nullable: true })
  gradingDelayMinutes?: number | null;

  /**
   * Compare students' work on this step and flag what looks alike. Hidden from step
   * responses like the grading notes, so students aren't told; StepsService adds the
   * settings for course staff.
   */
  @Property({ default: true, hidden: true })
  similarityCheckEnabled: boolean & Opt = true;

  /** Share of the class above which shared work is starter code. Null means the default. */
  @Property({ type: 'integer', nullable: true, hidden: true })
  similarityBoilerplatePercent?: number | null;

  /** How similar two submissions must be to be flagged. Null means the default. */
  @Property({ type: 'integer', nullable: true, hidden: true })
  similarityThresholdPercent?: number | null;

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

  @Index()
  @ManyToOne(() => Assignment)
  assignment!: Rel<Assignment>;

  @OneToMany(() => Solution, (solution) => solution.step)
  solutions = new Collection<Solution>(this);
}
