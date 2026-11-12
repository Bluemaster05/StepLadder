import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getDocker, type RunImage } from '../submissions/dockerRunner';
import {
  buildError,
  buildOnce,
  dockerStatusCode,
  ensurePlatformImage,
  imageExists,
  isApprovedGraderImage,
  platformImageFor,
} from '../submissions/graderImages';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';
import {
  getPlatformSettings,
  type ResolvedGraderConfig,
} from '../grader-configs/graderConfigStore';
import { GradingError } from '../submissions/gradingError';
import { GRADER_EXTRACT_SCRIPT } from '../submissions/prepareScript';
import { getGradingFilesDir } from '../common/functions/storagePaths';
import { stackOf } from '../logging/stackOf';
import { GraderImageBuild } from './entities/grader-image-build.entity';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from './enums/graderImageBuild.enum';
import {
  BUILD_EXTRACT_NAME,
  BUILD_ZIP_NAME,
  isPlatformTag,
  planImages,
} from './graderImageRecipes';
import { gradingFileSha256, upsertBuildRow } from './graderImageRows';

const BYTES_PER_MB = 1024 * 1024;
export const MAX_BUILD_LOG_CHARS = 256 * 1024;
const MAX_ERROR_CHARS = 2000;

/** The image a grading run will use, and the build row that made it (if any). */
export interface RunImageChoice extends RunImage {
  build: GraderImageBuild | null;
}

/** Keeps the start of a build's output, up to a limit. */
class BuildLog {
  private text = '';
  truncated = false;

  append(chunk: string) {
    const room = MAX_BUILD_LOG_CHARS - this.text.length;
    if (chunk.length > room) this.truncated = true;
    if (room > 0) this.text += chunk.slice(0, room);
  }

  toString() {
    return this.text;
  }
}

/** A progress message from Docker's build API. */
interface BuildEvent {
  stream?: string;
  status?: string;
  error?: string;
}

function isBuildEvent(value: unknown): value is BuildEvent {
  return typeof value === 'object' && value !== null;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Builds setup and grader images in the worker process (the only one with the Docker
 * socket) and records each build on its GraderImageBuild row. Grading runs and the
 * grader-images queue both come through here, so a tag is only ever built once at a time.
 */
@Injectable()
export class GraderImageBuilder {
  private readonly logger = new Logger(GraderImageBuilder.name);
  // Stored grading files never change (a new upload gets a new name), so hashes can be kept
  private readonly zipHashes = new Map<string, string>();

  constructor(private readonly entityManager: EntityManager) {}

  /**
   * Which image a run uses, building any missing layer first. Throws a GradingError the
   * student can read if a layer failed to build: the build isn't retried per submission,
   * only when the teacher changes the config or the grader, or asks for a rebuild.
   */
  async imageForRun(
    em: EntityManager,
    config: ResolvedGraderConfig,
    graderFileName: string,
  ): Promise<RunImageChoice> {
    const docker = getDocker();
    const needsZip = !!config.buildCommand?.trim();
    let zipSha: string | null = null;
    if (needsZip) {
      try {
        zipSha = await this.zipSha(graderFileName);
      } catch (err) {
        throw new GradingError(
          "This step's grading file is missing, so its grader image can't be built",
          { cause: err },
        );
      }
    }
    const plan = planImages(config, zipSha);
    if (!plan.usesSetupImages) {
      if (!isApprovedGraderImage(config.image)) {
        throw new GradingError(
          `The grader image "${config.image}" is no longer approved; pick another image in the step's grader config`,
        );
      }
      const image = platformImageFor(config.image);
      await ensurePlatformImage(docker, image);
      return { tag: image.tag, graderBaked: false, build: null };
    }

    // Parent row first, so the grader row's parent can be found by tag
    if (plan.setup) await upsertBuildRow(em, plan.setup, null);
    const top = plan.grader ?? plan.setup;
    if (!top) {
      throw new GradingError("This step's grader image couldn't be planned");
    }
    const row = await upsertBuildRow(
      em,
      top,
      top.kind === GraderImageKindEnum.GRADER ? graderFileName : null,
    );

    let ready: GraderImageBuild;
    try {
      ready = await this.ensure(em, row, false);
    } catch (err) {
      if (err instanceof GraderImageFailedError) {
        throw new GradingError(
          err.build.kind === GraderImageKindEnum.SETUP
            ? "The grader's setup command failed when its image was built. Your teacher can see why on the grader config."
            : "The grader's build command failed when its image was built. Your teacher can see why on the grader config.",
          { cause: new Error(err.build.error ?? 'Build failed') },
        );
      }
      throw err;
    }
    ready.lastUsedAt = new Date();
    await em.flush();
    return {
      tag: ready.tag,
      graderBaked: ready.kind === GraderImageKindEnum.GRADER,
      build: ready,
    };
  }

  /** Runs a queued build job. Failures are recorded on the row, not thrown. */
  async buildJob(em: EntityManager, tag: string, force: boolean) {
    const row = await em.findOne(GraderImageBuild, { tag });
    if (!row) {
      this.logger.warn(`No build row for ${tag}; skipping its job`);
      return;
    }
    try {
      await this.ensure(em, row, force);
    } catch (err) {
      if (err instanceof GraderImageFailedError) {
        if (err.build.id !== row.id) {
          // The setup image under it failed, so this one can't be built either
          await this.recordParentFailure(em, row, err.build);
        }
        return;
      }
      throw err;
    }
  }

  /** Removes these images (unless a container still uses them) and their rows. */
  async prune(em: EntityManager, tags: string[]) {
    const docker = getDocker();
    let removed = 0;
    let kept = 0;
    for (const tag of tags) {
      const row = await em.findOne(GraderImageBuild, { tag });
      if (row?.status === GraderImageBuildStatusEnum.BUILDING) {
        kept++;
        continue;
      }
      try {
        await docker.getImage(tag).remove();
      } catch (err) {
        const status = dockerStatusCode(err);
        // 404: already gone. 409: a container or a child image still uses it
        if (status !== 404) {
          kept++;
          if (status !== 409) {
            this.logger.warn(
              `Could not remove image ${tag}: ${messageOf(err)}`,
            );
          }
          continue;
        }
      }
      if (row) await em.remove(row).flush();
      removed++;
    }
    return { removed, kept };
  }

  /** Make sure the row's image (and everything under it) exists; returns the fresh row. */
  private async ensure(
    em: EntityManager,
    row: GraderImageBuild,
    force: boolean,
  ): Promise<GraderImageBuild> {
    await this.ensureParent(em, row.parentTag);
    const docker = getDocker();

    if (!force) {
      if (await imageExists(docker, row.tag)) {
        if (row.status !== GraderImageBuildStatusEnum.READY) {
          // Built by a job whose row update was lost, or rebuilt by hand
          row.status = GraderImageBuildStatusEnum.READY;
          row.error = null;
          await em.flush();
        }
        return row;
      }
      if (row.status === GraderImageBuildStatusEnum.FAILED) {
        throw new GraderImageFailedError(row);
      }
    }

    await buildOnce(row.tag, () => this.build(row.id, force));
    // The build may have run in another context (another run, or the queue)
    await em.refresh(row);
    if (row.status !== GraderImageBuildStatusEnum.READY) {
      throw new GraderImageFailedError(row);
    }
    return row;
  }

  private async ensureParent(em: EntityManager, parentTag: string) {
    if (isPlatformTag(parentTag)) {
      const approved = APPROVED_GRADER_IMAGES.find(
        (image) => platformImageFor(image).tag === parentTag,
      );
      if (!approved) {
        throw new GradingError(
          'This grader image is built on an image that is no longer approved; save the grader config again to update it',
        );
      }
      await ensurePlatformImage(getDocker(), platformImageFor(approved));
      return;
    }
    const parent = await em.findOne(GraderImageBuild, { tag: parentTag });
    if (!parent) {
      throw new GradingError(
        "This grader image's setup image is missing; save the grader config again to rebuild it",
      );
    }
    await this.ensure(em, parent, false);
  }

  private async recordParentFailure(
    em: EntityManager,
    row: GraderImageBuild,
    parent: GraderImageBuild,
  ) {
    row.status = GraderImageBuildStatusEnum.FAILED;
    row.error = `The setup image it builds on failed: ${parent.error ?? 'see its log'}`;
    row.finishedAt = new Date();
    await em.flush();
  }

  /** One Docker build, recorded on the row. Runs in its own EntityManager context. */
  private async build(buildId: number, force: boolean): Promise<void> {
    // Its own context, apart from the caller's unit of work (it may be another run's)
    const em = this.entityManager.fork();
    const row = await em.findOneOrFail(GraderImageBuild, { id: buildId });
    const limits = await getPlatformSettings(em);
    const docker = getDocker();

    row.status = GraderImageBuildStatusEnum.BUILDING;
    row.startedAt = new Date();
    row.finishedAt = null;
    row.error = null;
    row.log = null;
    row.logTruncated = false;
    row.sizeBytes = null;
    await em.flush();

    const log = new BuildLog();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, limits.maxBuildSeconds * 1000);
    const context = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-build-'));

    try {
      const files = ['Dockerfile'];
      await fs.writeFile(path.join(context, 'Dockerfile'), row.dockerfile);
      if (row.kind === GraderImageKindEnum.GRADER) {
        if (!row.zipFileName) {
          throw new Error('No grading file is recorded for this image');
        }
        try {
          await fs.copyFile(
            path.join(getGradingFilesDir(), path.basename(row.zipFileName)),
            path.join(context, BUILD_ZIP_NAME),
          );
        } catch {
          throw new Error(
            'The grading file for this image is missing; upload the grader again',
          );
        }
        await fs.writeFile(
          path.join(context, BUILD_EXTRACT_NAME),
          GRADER_EXTRACT_SCRIPT,
        );
        files.push(BUILD_ZIP_NAME, BUILD_EXTRACT_NAME);
      }

      const memory = limits.maxBuildMemoryMb * BYTES_PER_MB;
      const stream = await docker.buildImage(
        { context, src: files },
        {
          t: row.tag,
          memory,
          memswap: memory,
          cpushares: 512,
          rm: true,
          forcerm: true,
          nocache: force,
          labels: { 'stepladder.build': String(row.id) },
          abortSignal: controller.signal,
        },
      );
      await new Promise<void>((resolve, reject) => {
        docker.modem.followProgress(
          stream,
          (err: Error | null, output: unknown[]) => {
            const failure = err?.message ?? buildError(output ?? []);
            if (failure) reject(new Error(failure));
            else resolve();
          },
          (event: unknown) => {
            if (!isBuildEvent(event)) return;
            if (event.stream) log.append(event.stream);
            else if (event.error) log.append(`${event.error}\n`);
            else if (event.status) log.append(`${event.status}\n`);
          },
        );
      });

      const info = await docker.getImage(row.tag).inspect();
      const maxBytes = limits.maxImageMb * BYTES_PER_MB;
      if (info.Size > maxBytes) {
        await docker
          .getImage(row.tag)
          .remove()
          .catch(() => {});
        throw new Error(
          `The image is ${Math.ceil(info.Size / BYTES_PER_MB)} MB, over the platform limit of ${limits.maxImageMb} MB`,
        );
      }
      row.status = GraderImageBuildStatusEnum.READY;
      row.sizeBytes = info.Size;
    } catch (err) {
      row.status = GraderImageBuildStatusEnum.FAILED;
      row.error = (
        timedOut
          ? `The build took longer than ${limits.maxBuildSeconds} seconds (the platform limit)`
          : messageOf(err)
      ).slice(0, MAX_ERROR_CHARS);
      if (!timedOut) {
        this.logger.warn(`Image build ${row.tag} failed: ${row.error}`);
      }
    } finally {
      clearTimeout(timer);
      await fs
        .rm(context, { recursive: true, force: true })
        .catch((err: unknown) =>
          this.logger.warn('Could not remove a build context', stackOf(err)),
        );
      row.log = log.toString();
      row.logTruncated = log.truncated;
      row.finishedAt = new Date();
      await em.flush();
    }
  }

  private async zipSha(fileName: string): Promise<string> {
    let sha = this.zipHashes.get(fileName);
    if (!sha) {
      sha = await gradingFileSha256(fileName);
      this.zipHashes.set(fileName, sha);
    }
    return sha;
  }
}

/** A layer's latest build failed (and isn't being retried). */
export class GraderImageFailedError extends Error {
  constructor(readonly build: GraderImageBuild) {
    super(
      `Image ${build.tag} failed to build: ${build.error ?? 'unknown error'}`,
    );
    this.name = 'GraderImageFailedError';
  }
}
