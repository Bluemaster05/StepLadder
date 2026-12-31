import { type Opt, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { Lab } from './lab.entity';
import { LabSample } from './lab-sample.entity';
import { LabRun } from './lab-run.entity';
import type { ResolvedGraderConfig } from '../../grader-configs/graderConfigStore';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
} from '../enums/sandboxSession.enum';

/**
 * A playground shell: a grading container kept running with one sample's workspace laid
 * out, that the teacher can open terminals in and run the grader in by hand. The sandbox
 * process owns the container; this row is what the API and the reaper go by.
 */
@Entity()
@Index({ properties: ['owner', 'status'] })
@Index({ properties: ['status'] })
export class SandboxSession {
  [OptionalProps]?:
    | 'status'
    | 'startedAt'
    | 'lastActivityAt'
    | 'containerId'
    | 'error'
    | 'stage';

  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  owner!: Rel<User>;

  @ManyToOne(() => Lab, { deleteRule: 'cascade' })
  lab!: Rel<Lab>;

  @ManyToOne(() => LabSample, { deleteRule: 'cascade' })
  sample!: Rel<LabSample>;

  @Enum(() => SandboxSessionStatusEnum)
  status: SandboxSessionStatusEnum = SandboxSessionStatusEnum.STARTING;

  /** The step the container is at, or is moving to while CHANGING. */
  @Enum(() => SandboxStageEnum)
  stage: SandboxStageEnum = SandboxStageEnum.WORKSPACE;

  /** The grader zip the session runs with (a copy is kept while it's open). */
  @Property({ nullable: true, type: 'text' })
  graderFileName?: string | null;

  /** The access token's name when a teacher's coding agent started it; null from the web app. */
  @Property({ nullable: true, type: 'text' })
  agentName?: string | null;

  /** Runs the submission in a container of its own; terminals can open in either one. */
  @Property({ type: 'boolean', default: false })
  isolated: boolean & Opt = false;

  /** The setup layer's image, when the settings have a setup command. */
  @Property({ nullable: true, type: 'text' })
  setupImageTag?: string | null;

  /** The grader layer's image, when the lab has a build command. */
  @Property({ nullable: true, type: 'text' })
  buildImageTag?: string | null;

  /** The latest grader run in this session. */
  @ManyToOne(() => LabRun, { nullable: true, deleteRule: 'set null' })
  lastRun?: Rel<LabRun> | null;

  @Property({ nullable: true, type: 'text' })
  containerId?: string | null;

  /** The settings the session's container was started with, platform caps applied. */
  @Property({ type: 'json', nullable: true })
  configSnapshot?: ResolvedGraderConfig | null;

  @Property({ type: 'datetime' })
  startedAt: Date = new Date();

  /** Last shell input or action; the reaper ends sessions idle too long. */
  @Property({ type: 'datetime' })
  lastActivityAt: Date = new Date();

  @Property({ nullable: true, type: 'datetime' })
  endedAt?: Date | null;

  @Enum({ items: () => SandboxSessionEndReasonEnum, nullable: true })
  endReason?: SandboxSessionEndReasonEnum | null;

  /** Why the session couldn't start, or why its last step change failed. */
  @Property({ nullable: true, type: 'text' })
  error?: string | null;
}
