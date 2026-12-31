import { type Opt, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Lab } from './lab.entity';
import { LabSample } from './lab-sample.entity';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunPhaseEnum } from '../../grading-runs/enums/gradingRunPhase.enum';
import { GraderImageBuild } from '../../grader-images/entities/grader-image-build.entity';
import type { ResolvedGraderConfig } from '../../grader-configs/graderConfigStore';
import {
  ActivityStatusEnum,
  type ActivitySummary,
} from '../../submissions/activityLog';
import type { CheckpointRecord } from '../checkpoints';

/**
 * One run of a lab's grader on one of its samples. Mirrors GradingRun's outcome fields,
 * but lives apart from it so playground runs stay out of grading history and stats.
 */
@Entity()
@Index({ properties: ['lab', 'queuedAt'] })
@Index({ properties: ['sample', 'queuedAt'] })
@Index({ properties: ['status'] })
export class LabRun {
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

  @ManyToOne(() => Lab, { deleteRule: 'cascade' })
  lab!: Rel<Lab>;

  @ManyToOne(() => LabSample, { deleteRule: 'cascade' })
  sample!: Rel<LabSample>;

  @Enum(() => GradingStatusEnum)
  status: GradingStatusEnum = GradingStatusEnum.QUEUED;

  @Property({ type: 'datetime' })
  queuedAt: Date = new Date();

  @Property({ nullable: true, type: 'datetime' })
  startedAt?: Date | null;

  @Property({ nullable: true, type: 'datetime' })
  finishedAt?: Date | null;

  @Property({ nullable: true, type: 'text' })
  jobId?: string | null;

  @Property({ nullable: true, type: 'text' })
  workerId?: string | null;

  /** The settings the run used, with the platform caps applied. */
  @Property({ type: 'json', nullable: true })
  configSnapshot?: ResolvedGraderConfig | null;

  @Property({ nullable: true, type: 'text' })
  graderFileName?: string | null;

  /** The access token's name when a teacher's coding agent started it; null from the web app. */
  @Property({ nullable: true, type: 'text' })
  agentName?: string | null;

  /** The submission ran in a container of its own (see submissions/gradingPair.ts). */
  @Property({ type: 'boolean', default: false })
  isolated: boolean & Opt = false;

  /** A grader check; its result goes on the lab. Always isolated. */
  @Property({ type: 'boolean', default: false })
  isCheck: boolean & Opt = false;

  @Property({ nullable: true, type: 'text' })
  imageTag?: string | null;

  @ManyToOne(() => GraderImageBuild, { nullable: true, deleteRule: 'set null' })
  imageBuild?: Rel<GraderImageBuild> | null;

  @Enum({ items: () => GradingRunPhaseEnum, nullable: true })
  phase?: GradingRunPhaseEnum | null;

  @Property({ nullable: true, type: 'integer' })
  exitCode?: number | null;

  @Property({ type: 'boolean', default: false })
  timedOut: boolean = false;

  /** What the grader reported; a lab doesn't cap it at its points. */
  @Property({ nullable: true, type: 'double' })
  score?: number | null;

  /** Cleaned like students would see it. */
  @Property({ nullable: true, type: 'text' })
  feedbackHtml?: string | null;

  @Property({ nullable: true, type: 'text' })
  rawOutput?: string | null;

  @Property({ nullable: true, type: 'text' })
  errorReason?: string | null;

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

  @Property({ nullable: true, type: 'text' })
  report?: string | null;

  @Property({ type: 'boolean', default: false })
  reportTruncated: boolean = false;

  @Enum({
    items: () => ActivityStatusEnum,
    default: ActivityStatusEnum.NOT_REQUESTED,
  })
  activityStatus: ActivityStatusEnum = ActivityStatusEnum.NOT_REQUESTED;

  /** Saved in the run's own folder (getLabRunDir). */
  @Property({ nullable: true, type: 'text' })
  activityFileName?: string | null;

  @Property({ nullable: true, type: 'integer' })
  activityBytes?: number | null;

  @Property({ type: 'json', nullable: true })
  activitySummary?: ActivitySummary | null;

  /** Workspace checkpoints taken during the run, saved in its folder (see checkpoints.ts). */
  @Property({ type: 'json', nullable: true })
  checkpoints?: CheckpointRecord[] | null;
}
