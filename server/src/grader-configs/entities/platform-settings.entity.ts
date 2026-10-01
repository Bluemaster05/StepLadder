import { OptionalProps } from '@mikro-orm/core';
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';

export const PLATFORM_SETTINGS_ID = 1;

/**
 * App-wide settings platform admins control. A single row (id 1).
 * Grader configs can't ask for more time or memory than these caps allow, and runs
 * are held to them even if a cap is lowered after a config was saved. Likewise steps
 * can't accept uploads bigger than maxUploadMb.
 */
@Entity()
export class PlatformSettings {
  [OptionalProps]?: 'updatedAt';

  @PrimaryKey({ autoincrement: false })
  id!: number;

  @Property({ type: 'integer' })
  maxGraderTimeoutSeconds!: number;

  @Property({ type: 'integer' })
  maxGraderMemoryMb!: number;

  /** Largest upload anyone may send, in MB. Also caps each step's own limit. */
  @Property({ type: 'integer', default: 500 })
  maxUploadMb!: number;

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();
}
