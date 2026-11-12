import { createReadStream } from 'fs';
import { createHash } from 'crypto';
import * as path from 'path';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { GraderImageBuild } from './entities/grader-image-build.entity';
import { GraderImageBuildStatusEnum } from './enums/graderImageBuild.enum';
import { type LayerRecipe } from '@stepladder/grading-core';
import { getGradingFilesDir } from '../common/functions/storagePaths';

/** sha256 of a stored grading file. */
export function gradingFileSha256(fileName: string): Promise<string> {
  const filePath = path.join(getGradingFilesDir(), path.basename(fileName));
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * The build row for a recipe, created (QUEUED) if there isn't one. A grader image's row
 * points at the most recent stored copy of its zip, so it can be rebuilt after the step
 * that first used it replaced its file.
 *
 * Writes go through a fork, so neither a lost insert race (the API and the worker can
 * both create the same tag) nor an early flush touches the caller's unit of work, which
 * may hold a grading run that is still being filled in.
 */
export async function upsertBuildRow(
  em: EntityManager,
  recipe: LayerRecipe,
  zipFileName: string | null,
): Promise<GraderImageBuild> {
  const existing = await em.findOne(GraderImageBuild, { tag: recipe.tag });
  if (existing) {
    if (zipFileName && existing.zipFileName !== zipFileName) {
      await em
        .fork()
        .nativeUpdate(GraderImageBuild, { id: existing.id }, { zipFileName });
      existing.zipFileName = zipFileName;
    }
    return existing;
  }
  const fork = em.fork();
  const row = fork.create(GraderImageBuild, {
    tag: recipe.tag,
    kind: recipe.kind,
    parentTag: recipe.parentTag,
    dockerfile: recipe.dockerfile,
    zipSha256: recipe.zipSha256,
    zipFileName,
    status: GraderImageBuildStatusEnum.QUEUED,
  });
  try {
    await fork.persist(row).flush();
  } catch (err) {
    // Another request or the worker made it first; theirs is the row
    if (!(err instanceof UniqueConstraintViolationException)) throw err;
  }
  return em.findOneOrFail(GraderImageBuild, { tag: recipe.tag });
}
