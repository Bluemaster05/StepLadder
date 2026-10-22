import { OptionalProps } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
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
  [OptionalProps]?: 'updatedAt' | 'requestLogMode' | 'logRetentionDays';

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

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
