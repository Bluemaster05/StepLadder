import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { getDocker } from '../submissions/dockerRunner';
import {
  asDockerSnapshot,
  type DockerSnapshot,
  saveSnapshot,
  snapshotRow,
  StorageSnapshotKind,
} from '../storage/storageSnapshot';
import { pruneDangling, takeDockerInventory } from './dockerInventory';

/**
 * The worker's side of the storage page: measures what Docker has on disk and cleans up
 * after it. Runs from the grader-images queue, since only the worker has the socket.
 */
@Injectable()
export class DockerStorageService {
  private readonly logger = new Logger(DockerStorageService.name);

  /** Measure Docker's disk use and save it. `removed` refs are no longer pending. */
  async inventory(
    em: EntityManager,
    changes: Partial<Pick<DockerSnapshot, 'lastCleanup' | 'lastRemoval'>> & {
      removed?: string[];
    } = {},
  ): Promise<DockerSnapshot> {
    const row = await snapshotRow(em, StorageSnapshotKind.DOCKER);
    const previous = asDockerSnapshot(row.data);
    const snapshot = await takeDockerInventory(getDocker(), previous);
    if (changes.lastCleanup) snapshot.lastCleanup = changes.lastCleanup;
    if (changes.lastRemoval) snapshot.lastRemoval = changes.lastRemoval;
    const removed = new Set(changes.removed ?? []);
    // Re-read so refs the API queued while this ran aren't lost
    const current = await snapshotRow(em, StorageSnapshotKind.DOCKER);
    await saveSnapshot(em, StorageSnapshotKind.DOCKER, snapshot, new Date(), {
      pendingRemoval: current.pendingRemoval.filter((ref) => !removed.has(ref)),
    });
    if (snapshot.error) this.logger.warn(snapshot.error);
    return snapshot;
  }

  /** After removing images: note what happened and measure again. */
  async afterRemoval(
    em: EntityManager,
    refs: string[],
    result: { removed: number; kept: number },
  ) {
    await this.inventory(em, {
      removed: refs,
      lastRemoval: { at: new Date().toISOString(), ...result },
    });
  }

  /** Remove dangling images and unused build cache, then measure again. */
  async pruneDangling(em: EntityManager) {
    const result = await pruneDangling(getDocker());
    this.logger.log(
      `Removed ${result.imagesDeleted} dangling image layers (${result.imageBytesReclaimed} bytes) and ${result.buildCacheBytesReclaimed} bytes of build cache`,
    );
    await this.inventory(em, {
      lastCleanup: { at: new Date().toISOString(), ...result },
    });
    return result;
  }
}
