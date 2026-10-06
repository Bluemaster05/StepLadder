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

  @Property({ onCreate: () => new Date() })
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
