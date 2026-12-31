import { type Opt, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Submission } from '../../submissions/entities/submission.entity';
import { Step } from '../../steps/entities/step.entity';
import { User } from '../../users/entities/user.entity';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../enums/gradingRunTrigger.enum';
import { GradingRunPhaseEnum } from '../enums/gradingRunPhase.enum';
import { GraderImageBuild } from '../../grader-images/entities/grader-image-build.entity';
import type { ResolvedGraderConfig } from '../../grader-configs/graderConfigStore';
import {
  ActivityStatusEnum,
  type ActivitySummary,
} from '../../submissions/activityLog';

/**
 * One execution of the autograder for a submission. A submission can have several:
 * the first grade, teacher re-runs, and retries after a worker crash. The submission's
 * own status/timing fields summarize its latest run; these rows keep the history.
 * Output and error detail are for teachers and TAs only.
 */
@Entity()
@Index({ properties: ['submission', 'runNumber'] })
@Index({ properties: ['status'] })
@Index({ properties: ['queuedAt'] })
// Finds and counts the runs of a set of steps from the index alone: the runs table, its
// summary and the dashboards would otherwise read every run on the platform
@Index({
  name: 'grading_run_step_history_index',
  expression:
    'create index "grading_run_step_history_index" on "grading_run" ("step_id", "id" desc) include ("submission_id", "status", "trigger", "queued_at", "started_at", "finished_at")',
})
export class GradingRun {
  [OptionalProps]?:
    | 'status'
    | 'queuedAt'
    | 'timedOut'
    | 'stdoutTruncated'
    | 'stderrTruncated'
    | 'reportTruncated'
    | 'activityStatus';

  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Submission, { deleteRule: 'cascade' })
  submission!: Rel<Submission>;

  // The submission's step, which never changes. Copied here so a course's runs can be found
  // without going through every submission (the step's course can change, so it isn't copied)
  @ManyToOne(() => Step, { deleteRule: 'cascade' })
  step!: Rel<Step>;

  // 1, 2, 3... per submission
  @Property({ type: 'integer' })
  runNumber!: number;

  @Enum(() => GradingRunTriggerEnum)
  trigger!: GradingRunTriggerEnum;

  // Who asked for a re-run
  @Index()
  @ManyToOne(() => User, { nullable: true, deleteRule: 'set null' })
  requestedBy?: Rel<User> | null;

  @Enum(() => GradingStatusEnum)
  status: GradingStatusEnum = GradingStatusEnum.QUEUED;

  @Property({ nullable: true, type: 'text' })
  jobId?: string | null;

  // X-Request-Id of the API request that queued it; logs from the run carry the same id
  @Property({ nullable: true, type: 'text' })
  requestId?: string | null;

  // In the future while the step's grading delay holds the run back
  @Property({ type: 'datetime' })
  queuedAt: Date = new Date();

  @Property({ nullable: true, type: 'datetime' })
  startedAt?: Date | null;

  @Property({ nullable: true, type: 'datetime' })
  finishedAt?: Date | null;

  // Stored grading file this run used, to spot runs made with an older grader
  @Property({ nullable: true, type: 'text' })
  graderFileName?: string | null;

  @Property({ nullable: true, type: 'text' })
  image?: string | null;

  // The Docker image the run actually used: the platform image, or a setup/grader image
  @Property({ nullable: true, type: 'text' })
  imageTag?: string | null;

  // The build that made imageTag, when it came from a config's setup or build command
  @Index()
  @ManyToOne(() => GraderImageBuild, { nullable: true, deleteRule: 'set null' })
  imageBuild?: Rel<GraderImageBuild> | null;

  // hostname:pid of the worker process that ran it
  @Property({ nullable: true, type: 'text' })
  workerId?: string | null;

  @Property({ nullable: true, type: 'integer' })
  exitCode?: number | null;

  @Property({ type: 'boolean', default: false })
  timedOut: boolean = false;

  // Score exactly as the grader wrote it, before capping at the step's points
  @Property({ nullable: true, type: 'double' })
  reportedScore?: number | null;

  @Property({ nullable: true, type: 'double' })
  finalScore?: number | null;

  // Feedback this run produced (the submission only keeps the latest run's)
  @Property({ nullable: true, type: 'text' })
  feedbackHtml?: string | null;

  // Contents of out/out.json, capped
  @Property({ nullable: true, type: 'text' })
  rawOutput?: string | null;

  @Enum({ items: () => GradingRunPhaseEnum, nullable: true })
  phase?: GradingRunPhaseEnum | null;

  // Same reason students see
  @Property({ nullable: true, type: 'text' })
  errorReason?: string | null;

  // Staff-only: underlying error, e.g. the file that was missing
  @Property({ nullable: true, type: 'text' })
  errorDetail?: string | null;

  @Property({ nullable: true, type: 'text' })
  stdout?: string | null;

  @Property({ type: 'boolean', default: false })
  stdoutTruncated: boolean = false;

  @Property({ nullable: true, type: 'text' })
  stderr?: string | null;

  @Property({ type: 'boolean', default: false })
  stderrTruncated: boolean = false;

  // The submission ran in a container of its own (see submissions/gradingPair.ts)
  @Property({ type: 'boolean', default: false })
  isolated: boolean & Opt = false;

  // The grader config this run used, as it was then (configs can change or be deleted later)
  @Property({ type: 'json', nullable: true })
  configSnapshot?: ResolvedGraderConfig | null;

  // Contents of the config's optional report file
  @Property({ nullable: true, type: 'text' })
  report?: string | null;

  @Property({ type: 'boolean', default: false })
  reportTruncated: boolean = false;

  // Activity log, when the config records one. The log itself is a file in storage
  @Enum({
    items: () => ActivityStatusEnum,
    default: ActivityStatusEnum.NOT_REQUESTED,
  })
  activityStatus: ActivityStatusEnum = ActivityStatusEnum.NOT_REQUESTED;

  @Property({ nullable: true, type: 'text' })
  activityFileName?: string | null;

  // Size of the saved (gzipped) log
  @Property({ nullable: true, type: 'integer' })
  activityBytes?: number | null;

  @Property({ type: 'json', nullable: true })
  activitySummary?: ActivitySummary | null;
}
