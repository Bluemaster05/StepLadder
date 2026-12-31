import { type Opt, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import type { GraderCheck } from '../../grader-configs/graderCheck';
import type { NormalizedGraderSettings } from '../../grader-configs/graderConfigValues';

/**
 * A teacher's grading playground: grader settings, a grader zip and sample submissions to
 * try them on, with no assignment or step. Its runs never show up in grading history.
 */
@Entity()
@Index({ properties: ['owner'] })
export class Lab {
  [OptionalProps]?:
    | 'createdAt'
    | 'updatedAt'
    | 'buildCommand'
    | 'graderFileName'
    | 'graderOriginalName'
    | 'sourceConfig'
    | 'graderCheck'
    | 'lastOpenedAt';

  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  owner!: Rel<User>;

  @Property({ length: 80 })
  name!: string;

  /** The grader config settings the lab runs with, checked like a saved config's. */
  @Property({ type: 'json' })
  settings!: NormalizedGraderSettings;

  /** Like a step's build command: runs once, baked into the grader image. */
  @Property({ type: 'text', nullable: true })
  buildCommand?: string | null;

  /** The points handed to the grader, like a step's points. */
  @Property({ type: 'integer', default: 100 })
  totalPoints: number & Opt = 100;

  /** Stored in the grading files folder, so grader images are cached like a step's. */
  @Property({ type: 'text', nullable: true })
  graderFileName?: string | null;

  @Property({ type: 'text', nullable: true })
  graderOriginalName?: string | null;

  /** The saved config this lab was started from, for "Update config". */
  @ManyToOne(() => GraderConfig, { nullable: true, deleteRule: 'set null' })
  sourceConfig?: Rel<GraderConfig> | null;

  /**
   * Its runs and shells put student code in the grader's container, and saving it to a step
   * offers that for the step too (Step.singleContainer). Settings only isolated runs use are
   * kept for when it is turned off.
   */
  @Property({ type: 'boolean', default: false })
  singleContainer: boolean & Opt = false;

  /** The latest finished grader check. It only counts while its fingerprint still fits. */
  @Property({ type: 'json', nullable: true })
  graderCheck?: GraderCheck | null;

  /** When its owner last opened it in the app; a coding agent using it doesn't count. */
  @Property({ type: 'datetime', nullable: true })
  lastOpenedAt?: Date | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
