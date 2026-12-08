import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import { parseDockerImages } from '../../grader-configs/graderDocker';
import { Lab } from '../../labs/entities/lab.entity';
import { pruneDockerImageTarballs } from '../../submissions/dockerImageCache';
import { JobDefinition } from '../jobDefinition';

const HOUR_MS = 60 * 60 * 1000;
/**
 * A tarball no config or lab lists is kept this long after a run last used it, so a run
 * that resolved its config just before an edit still finds its images.
 */
export const UNUSED_TARBALL_HOURS = 24;

/**
 * Deletes saved Docker images (STORAGE_DIR/docker-images) that no grader config or
 * playground lab with Docker allowed lists any more. The API and the worker share
 * STORAGE_DIR, so the API deletes them itself.
 */
@Injectable()
export class PruneDockerImageTarballsJob implements JobDefinition {
  readonly key = 'prune-docker-image-tarballs';
  readonly name = 'Remove unused Docker images for runs';
  readonly description = `Deletes Docker images saved for grading runs that no grader config or lab lists any more and that no run has used for ${UNUSED_TARBALL_HOURS} hours.`;
  readonly defaultEveryMinutes = 6 * 60;

  async run(em: EntityManager, now = new Date()) {
    const referenced = new Set<string>();
    const configs = await em.find(
      GraderConfig,
      { allowDocker: true },
      { fields: ['dockerImages'] },
    );
    for (const config of configs) {
      for (const image of parseDockerImages(config.dockerImages)) {
        referenced.add(image);
      }
    }
    const labs = await em.find(Lab, {}, { fields: ['settings'] });
    for (const lab of labs) {
      if (!lab.settings.allowDocker) continue;
      for (const image of parseDockerImages(lab.settings.dockerImages)) {
        referenced.add(image);
      }
    }
    const result = await pruneDockerImageTarballs(
      referenced,
      UNUSED_TARBALL_HOURS * HOUR_MS,
      now.getTime(),
    );
    return {
      removed: result.removed,
      removedMb: Math.round(result.removedBytes / (1024 * 1024)),
      kept: result.kept,
    };
  }
}
