import { OptionalProps, type Rel } from '@mikro-orm/core';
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
import type { ResolvedGraderConfig } from '../../grader-configs/graderConfigStore';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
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
    'status' | 'startedAt' | 'lastActivityAt' | 'containerId' | 'error';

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

  /** Why the session couldn't start, for the teacher. */
  @Property({ nullable: true, type: 'text' })
  error?: string | null;
}
