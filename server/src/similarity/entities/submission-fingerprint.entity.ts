import { type Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  OneToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Solution } from '../../submissions/entities/solution.entity';
import { Submission } from '../../submissions/entities/submission.entity';
import type { ContentKind, FingerprintedFile } from '../engine/fingerprint';

/**
 * What a scan compares of one student's work on a step, so an upload is only read once. One
 * row per solution, for the attempt that counts: a newer one replaces it.
 */
@Entity()
export class SubmissionFingerprint {
  @PrimaryKey()
  id!: number;

  @OneToOne(() => Solution, { deleteRule: 'cascade' })
  solution!: Rel<Solution>;

  @Index()
  @ManyToOne(() => Submission, { deleteRule: 'cascade' })
  submission!: Rel<Submission>;

  /** ENGINE_VERSION when it was made; an older one is made again. */
  @Property({ type: 'integer' })
  engineVersion!: number;

  @Property({ type: 'text' })
  kind!: ContentKind;

  @Property({ type: 'text', nullable: true })
  contentSha256?: string | null;

  @Property({ type: 'integer' })
  tokenCount!: number;

  @Property({ type: 'json' })
  files!: FingerprintedFile[];

  /** Little-endian 32-bit hashes; at most MAX_FINGERPRINTS of them. */
  @Property({ type: 'blob', lazy: true })
  hashes!: Uint8Array;

  @Property()
  isSampled!: boolean;

  @Property()
  isPartial!: boolean;

  @Property({ type: 'datetime', onCreate: () => new Date() })
  indexedAt: Date & Opt = new Date();
}
