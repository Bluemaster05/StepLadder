import type { Opt, Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  OneToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Step } from '../../steps/entities/step.entity';
import { SimilarityWarningEnum } from '../enums/similarityWarning.enum';

/** What a step's last similarity scan looked at and found out. */
@Entity()
export class SimilarityStepState {
  @PrimaryKey()
  id!: number;

  @OneToOne(() => Step, { deleteRule: 'cascade' })
  step!: Rel<Step>;

  /** Of the work and settings compared. A scan that would compare the same again is skipped. */
  @Property({ type: 'text' })
  scanKey!: string;

  @Property({ type: 'datetime' })
  scannedAt!: Date;

  @Property({ type: 'integer' })
  durationMs!: number;

  @Property({ type: 'integer' })
  studentCount!: number;

  /** Students with nothing left to compare once shared code was left out. */
  @Property({ type: 'integer', default: 0 })
  mostlySharedCount: number & Opt = 0;

  /** Submissions with files left out for being too big or too many. */
  @Property({ type: 'integer', default: 0 })
  partialCount: number & Opt = 0;

  @Property({ type: 'integer' })
  appliedThreshold!: number;

  @Enum({ items: () => SimilarityWarningEnum, nullable: true })
  warning?: SimilarityWarningEnum | null;

  /** What was left out as starter code, so a comparison can show it apart. */
  @Property({ type: 'blob', lazy: true })
  boilerplate!: Uint8Array;

  /** Hashes above this weren't compared; 2^32 - 1 when all were. */
  @Property({ type: 'double' })
  hashLimit!: number;
}
