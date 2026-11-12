import { OptionalProps } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { DEFAULT_BUILD_LIMITS } from '@stepladder/grading-core';
import { RequestLogModeEnum } from '../../logging/enums/requestLogMode.enum';

export const PLATFORM_SETTINGS_ID = 1;

/**
 * App-wide settings platform admins control. A single row (id 1).
 * Grader configs can't ask for more time or memory than these caps allow, and runs
 * are held to them even if a cap is lowered after a config was saved. Likewise steps
 * can't accept uploads bigger than maxUploadMb. It also holds the logging settings.
 */
@Entity()
export class PlatformSettings {
  [OptionalProps]?:
    | 'updatedAt'
    | 'requestLogMode'
    | 'logRetentionDays'
    | 'maxBuildSeconds'
    | 'maxBuildMemoryMb'
    | 'maxImageMb';

  @PrimaryKey({ autoincrement: false })
  id!: number;

  @Property({ type: 'integer' })
  maxGraderTimeoutSeconds!: number;

  @Property({ type: 'integer' })
  maxGraderMemoryMb!: number;

  /** Largest upload anyone may send, in MB. Also caps each step's own limit. */
  @Property({ type: 'integer', default: 500 })
  maxUploadMb!: number;

  /** Which API requests the request log keeps. */
  @Enum({
    items: () => RequestLogModeEnum,
    default: RequestLogModeEnum.ERRORS,
  })
  requestLogMode: RequestLogModeEnum = RequestLogModeEnum.ERRORS;

  /** App logs and request log rows older than this are deleted. */
  @Property({ type: 'integer', default: 30 })
  logRetentionDays: number = 30;

  /** Longest a grader setup or build image may take to build. */
  @Property({ type: 'integer', default: DEFAULT_BUILD_LIMITS.maxBuildSeconds })
  maxBuildSeconds: number = DEFAULT_BUILD_LIMITS.maxBuildSeconds;

  /** Memory a grader image build may use, in MB. */
  @Property({ type: 'integer', default: DEFAULT_BUILD_LIMITS.maxBuildMemoryMb })
  maxBuildMemoryMb: number = DEFAULT_BUILD_LIMITS.maxBuildMemoryMb;

  /** Largest grader image a build may produce, in MB; bigger ones are removed and fail. */
  @Property({ type: 'integer', default: DEFAULT_BUILD_LIMITS.maxImageMb })
  maxImageMb: number = DEFAULT_BUILD_LIMITS.maxImageMb;

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
