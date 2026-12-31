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
import { NetworkAccessEnum } from '../enums/networkAccess.enum';
import { StudentNetworkEnum } from '../enums/studentNetwork.enum';
import { DEFAULT_ISOLATION_SETTINGS } from '../graderConfigDefaults';

/**
 * The grading environment for autograded steps: where files go in the container, how
 * the grader is started, and the container's limits and network access.
 *
 * Teachers own their configs and can share one across their steps. One config is the
 * app-wide default (isSystemDefault, no owner), used by steps that don't pick one;
 * only platform admins can edit it.
 *
 * Paths are relative to the container's /workspace.
 */
@Entity()
@Index({ properties: ['owner'] })
// At most one app-wide default
@Index({
  name: 'grader_config_single_system_default',
  expression:
    'create unique index "grader_config_single_system_default" on "grader_config" ("is_system_default") where is_system_default',
})
export class GraderConfig {
  [OptionalProps]?: 'isSystemDefault' | 'createdAt' | 'updatedAt';

  @PrimaryKey()
  id!: number;

  @Property({ length: 80 })
  name!: string;

  @Property({ type: 'text', nullable: true })
  description?: string | null;

  /**
   * The teacher's own notes, e.g. the build command and files each step needs. Shown only to
   * people who can open the config, and kept in exports.
   */
  @Property({ type: 'text', nullable: true })
  notes?: string | null;

  @Property({ type: 'boolean', default: false })
  isSystemDefault: boolean = false;

  // Null only for the app-wide default
  @ManyToOne(() => User, { nullable: true, deleteRule: 'cascade' })
  owner?: Rel<User> | null;

  // --- Environment ---

  @Property({ type: 'text' })
  image!: string;

  @Enum(() => NetworkAccessEnum)
  networkAccess!: NetworkAccessEnum;

  @Property({ type: 'integer' })
  timeoutSeconds!: number;

  @Property({ type: 'integer' })
  memoryMb!: number;

  // --- Files in and out ---

  // JSON the app writes for the grader (points, paths)
  @Property({ type: 'text' })
  inputFilePath!: string;

  // JSON the grader writes: { score, feedbackHtml }
  @Property({ type: 'text' })
  outputFilePath!: string;

  // Optional longer log the grader writes; saved on the run for staff
  @Property({ type: 'text', nullable: true })
  reportFilePath?: string | null;

  @Property({ type: 'text' })
  studentDir!: string;

  @Property({ type: 'text' })
  graderDir!: string;

  // Where a text step's answer is written, inside studentDir
  @Property({ type: 'text' })
  textAnswerFileName!: string;

  // --- Setup (built into an image once, not run per submission; steps add a build command) ---

  /** Runs as root, with internet, when the setup image is built: runtimes and tools. */
  @Property({ type: 'text', nullable: true })
  setupCommand?: string | null;

  // --- Running ---

  // Run with `bash -c`, from workingDir
  @Property({ type: 'text' })
  command!: string;

  @Property({ type: 'text' })
  workingDir!: string;

  // A zip whose only entry is one folder is unpacked from inside that folder
  @Property({ type: 'boolean' })
  unwrapSingleFolder!: boolean;

  /** Trace what each run's grader command does (processes, network, file changes). */
  @Property({ type: 'boolean', default: false })
  recordActivity: boolean & Opt = false;

  /** Also trace every file opened. Much slower on graders that load many files. */
  @Property({ type: 'boolean', default: false })
  recordFileOpens: boolean & Opt = false;

  /** Run a Docker daemon in each run's container (needs Sysbox on the grading host). */
  @Property({ type: 'boolean', default: false })
  allowDocker: boolean & Opt = false;

  /** Images loaded into that daemon before the grader starts, one per line. */
  @Property({ type: 'text', nullable: true })
  dockerImages?: string | null;

  // --- Isolated runs: the submission in a container of its own (docs/GradingIsolation.md) ---

  /** Give the grader container a read-only copy of the student's files. */
  @Property({ type: 'boolean', default: false })
  shareSubmission: boolean & Opt = false;

  /** What the student container can reach. */
  @Enum({ items: () => StudentNetworkEnum, default: StudentNetworkEnum.NONE })
  studentNetwork: StudentNetworkEnum & Opt = StudentNetworkEnum.NONE;

  /** The student container's memory limit; memoryMb is then the grader container's. */
  @Property({
    type: 'integer',
    default: DEFAULT_ISOLATION_SETTINGS.studentMemoryMb,
  })
  studentMemoryMb: number & Opt = DEFAULT_ISOLATION_SETTINGS.studentMemoryMb;

  @Property({ onCreate: () => new Date() })
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
