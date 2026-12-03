import { type Opt } from '@mikro-orm/core';
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';

/**
 * The last measurement of one kind of storage, kept so the storage page doesn't walk the
 * disk or ask Docker on every load. One row per kind: FILES (measured by the API, which
 * owns STORAGE_DIR) and DOCKER (measured by the grading worker, which has the socket).
 */
@Entity()
export class StorageSnapshot {
  // StorageSnapshotKind
  @PrimaryKey({ type: 'text' })
  kind!: string;

  // FilesSnapshot or DockerSnapshot (see storageSnapshot.ts); null until first measured
  @Property({ type: 'json', nullable: true })
  data?: unknown;

  @Property({ type: 'datetime', nullable: true })
  measuredAt?: Date | null;

  // Set when a new measurement is asked for; it's in progress while this is after measuredAt
  @Property({ type: 'datetime', nullable: true })
  requestedAt?: Date | null;

  // DOCKER: image tags or ids queued for removal, cleared by the next measurement
  @Property({ type: 'json', default: '[]' })
  pendingRemoval: string[] & Opt = [];
}
