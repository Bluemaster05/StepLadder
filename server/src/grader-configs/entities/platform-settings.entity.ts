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
  [OptionalProps]?:
    | 'updatedAt'
    | 'requestLogMode'
    | 'logRetentionDays'
    | 'slowRequestMs'
    | 'maxBuildSeconds'
    | 'maxBuildMemoryMb'
    | 'maxImageMb'
    | 'sandboxShellEnabled'
    | 'maxSandboxSessions'
    | 'agentAccessEnabled';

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

  /** Requests that take at least this long are slow: the request log keeps them in either mode. */
  @Property({ type: 'integer', default: 1000 })
  slowRequestMs: number = 1000;

  /** App logs and request log rows older than this are deleted. */
  @Property({ type: 'integer', default: 30 })
  logRetentionDays: number = 30;

  /** Longest a grader setup or build image may take to build. */
  @Property({ type: 'integer', default: 900 })
  maxBuildSeconds: number = 900;

  /** Memory a grader image build may use, in MB. */
  @Property({ type: 'integer', default: 2048 })
  maxBuildMemoryMb: number = 2048;

  /** Largest grader image a build may produce, in MB; bigger ones are removed and fail. */
  @Property({ type: 'integer', default: 4096 })
  maxImageMb: number = 4096;

  /** Teachers may open shells in playground containers. Off stops new ones. */
  @Property({ type: 'boolean', default: true })
  sandboxShellEnabled: boolean = true;

  /** Playground shell sessions open at once, across all teachers. */
  @Property({ type: 'integer', default: 5 })
  maxSandboxSessions: number = 5;

  /** Teachers' coding agents may use the playground with access tokens. Off refuses every token. */
  @Property({ type: 'boolean', default: true })
  agentAccessEnabled: boolean = true;

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
