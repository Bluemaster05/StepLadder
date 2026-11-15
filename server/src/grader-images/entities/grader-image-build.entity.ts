import { type Opt, OptionalProps } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from '../enums/graderImageBuild.enum';

/**
 * One Docker image made from a grader config's setup or build command. The tag is a hash
 * of everything that goes into the image, so configs and steps with the same inputs share
 * one build, and a change to any input means a new tag (and a new row).
 *
 * The row holds what the worker needs to build it again (Dockerfile, parent, zip), so a
 * build can be queued with just its tag.
 */
@Entity()
@Index({ properties: ['status'] })
export class GraderImageBuild {
  [OptionalProps]?:
    'status' | 'logTruncated' | 'retryable' | 'queuedAt' | 'createdAt';

  @PrimaryKey()
  id!: number;

  @Property({ type: 'text', unique: true })
  tag!: string;

  @Enum(() => GraderImageKindEnum)
  kind!: GraderImageKindEnum;

  // The image this one is built FROM: a setup image's tag or the platform image's
  @Property({ type: 'text' })
  parentTag!: string;

  @Property({ type: 'text' })
  dockerfile!: string;

  // GRADER builds: the stored grading file to unpack, and its sha256 (part of the tag)
  @Property({ type: 'text', nullable: true })
  zipFileName?: string | null;

  @Property({ type: 'text', nullable: true })
  zipSha256?: string | null;

  @Enum({
    items: () => GraderImageBuildStatusEnum,
    default: GraderImageBuildStatusEnum.QUEUED,
  })
  status: GraderImageBuildStatusEnum = GraderImageBuildStatusEnum.QUEUED;

  // Docker's build output, capped
  @Property({ type: 'text', nullable: true })
  log?: string | null;

  @Property({ type: 'boolean', default: false })
  logTruncated: boolean & Opt = false;

  // Why the build failed, in words a teacher can act on
  @Property({ type: 'text', nullable: true })
  error?: string | null;

  /**
   * The failure wasn't the teacher's command (e.g. Docker went away or the disk filled), so
   * the next run tries again after a short wait instead of failing on it for good.
   */
  @Property({ type: 'boolean', default: false })
  retryable: boolean & Opt = false;

  // double, not bigint, so it reads back as a number
  @Property({ type: 'double', nullable: true })
  sizeBytes?: number | null;

  @Property({ type: 'datetime' })
  queuedAt: Date & Opt = new Date();

  @Property({ type: 'datetime', nullable: true })
  startedAt?: Date | null;

  @Property({ type: 'datetime', nullable: true })
  finishedAt?: Date | null;

  // Last grading run that used the image; old unused images are pruned
  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
