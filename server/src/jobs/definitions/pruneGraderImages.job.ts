import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../jobDefinition';
import { GraderImageBuild } from '../../grader-images/entities/grader-image-build.entity';
import { GraderImageBuildStatusEnum } from '../../grader-images/enums/graderImageBuild.enum';
import { GraderImageBuildsService } from '../../grader-images/grader-image-builds.service';
import { GraderImageQueueService } from '../../grader-images/graderImageQueue';

const DAY_MS = 24 * 60 * 60 * 1000;
/** An image no config or step uses any more is kept this long after it was last used. */
export const UNUSED_IMAGE_DAYS = 14;

/**
 * Labs are deliberately left out of "current": a playground lab's setup image is removed
 * 14 days after its last run, like any image no config or step uses, and is built again
 * the next time the lab runs. The storage page can remove any image sooner.
 *
 * Removes setup and grader images that no current config or step would use and that
 * haven't been used for a while. The API has no Docker access, so this picks them and
 * queues their removal; the grading worker removes the images and their build rows.
 */
@Injectable()
export class PruneGraderImagesJob implements JobDefinition {
  readonly key = 'prune-grader-images';
  readonly name = 'Remove unused grader images';
  readonly description = `Removes setup and grader images that no grader config or step uses any more and that no run has used for ${UNUSED_IMAGE_DAYS} days.`;
  readonly defaultEveryMinutes = 24 * 60;

  constructor(
    private readonly builds: GraderImageBuildsService,
    private readonly queue: GraderImageQueueService,
  ) {}

  async run(em: EntityManager, now = new Date()) {
    const cutoff = now.getTime() - UNUSED_IMAGE_DAYS * DAY_MS;
    const current = await this.builds.currentTags();
    const rows = await em.find(GraderImageBuild, {
      status: { $ne: GraderImageBuildStatusEnum.BUILDING },
    });
    const unused = rows.filter((row) => {
      const lastTouched = row.lastUsedAt ?? row.finishedAt ?? row.createdAt;
      return !current.has(row.tag) && lastTouched.getTime() < cutoff;
    });
    await this.queue.enqueuePrune(unused.map((row) => row.tag));
    return {
      queuedForRemoval: unused.length,
      kept: rows.length - unused.length,
    };
  }
}
