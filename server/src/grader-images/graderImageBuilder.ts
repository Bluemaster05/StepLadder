import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { setTimeout as sleep } from 'timers/promises';
import type Docker from 'dockerode';
import { getDocker, type RunImage } from '../submissions/dockerRunner';
import {
  buildError,
  buildOnce,
  dockerStatusCode,
  ensurePlatformImage,
  imageExists,
  inFlightBuild,
  isApprovedGraderImage,
  platformImageFor,
} from '../submissions/graderImages';
import { closeBuildLock } from '../submissions/imageBuildLock';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';
import {
  getPlatformSettings,
  type ResolvedGraderConfig,
} from '../grader-configs/graderConfigStore';
import { GradingError } from '../submissions/gradingError';
import { writeImports } from '../submissions/graderTools';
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
  BUILD_IMPORTS_NAME,
  BUILD_ZIP_NAME,
  type ImagePlan,
  isPlatformTag,
  type LayerRecipe,
  planImages,
} from './graderImageRecipes';
import { gradingFileSha256, upsertBuildRow } from './graderImageRows';
import { GraderImageQueueService } from './graderImageQueue';

const BYTES_PER_MB = 1024 * 1024;
export const MAX_BUILD_LOG_CHARS = 256 * 1024;
const MAX_ERROR_CHARS = 2000;
/** A build that failed for a server reason (not the command) is tried again after this. */
export const RETRY_FAILED_BUILD_AFTER_MS = 60_000;
/** How often a running build's log is saved, so the build page can follow it. */
const LOG_SAVE_INTERVAL_MS = 5_000;
/** Docker can briefly report a just-built tag missing; it is looked up this many times. */
const INSPECT_ATTEMPTS = 3;
const INSPECT_RETRY_MS = 1_000;

/** The image a grading run will use, and the build row that made it (if any). */
export interface RunImageChoice extends RunImage {
  build: GraderImageBuild | null;
}

/** The images under a run, from the bottom up; null for a layer the config doesn't use. */
export interface LayerImages {
  platformTag: string;
  /** After the setup command. */
  setupTag: string | null;
  /** After the grader zip was unpacked and the build command run. */
  graderTag: string | null;
  /** The image runs use (the top layer). */
  runImage: RunImage;
}

/** The image for an isolated run's student container: everything but the grader. */
export function studentImageOf(layers: LayerImages): RunImage {
  return { tag: layers.setupTag ?? layers.platformTag, graderBaked: false };
}

/** Keeps the start of a build's output, up to a limit. */
class BuildLog {
  private text = '';
  truncated = false;
  changed = false;

  append(chunk: string) {
    const room = MAX_BUILD_LOG_CHARS - this.text.length;
    if (chunk.length > room) this.truncated = true;
    if (room > 0) {
      this.text += chunk.slice(0, room);
      this.changed = true;
    }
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
 * A failure the teacher has to fix: a command exited non-zero, the image is too big, or the
 * grading file is gone. Anything else (Docker unreachable, disk full) is the server's and is
 * retried.
 */
class TeacherBuildError extends Error {}

function unapprovedImage(image: string): GradingError {
  return new GradingError(
    `The grader image "${image}" is no longer approved; pick another image in the step's grader config`,
  );
}

/** Whether a failed build is waiting out its retry delay rather than failed for good. */
function retryDue(row: GraderImageBuild, now = Date.now()): boolean {
  return (
    row.retryable &&
    (row.finishedAt?.getTime() ?? 0) <= now - RETRY_FAILED_BUILD_AFTER_MS
  );
}

/**
 * Builds setup and grader images and records each build on its GraderImageBuild row.
 * Grading runs, the grader-images queue (Grading worker) and playground shells (Sandbox)
 * all come through here. buildOnce locks each tag in Redis, so a tag is only ever built
 * once at a time, across processes too.
 */
@Injectable()
export class GraderImageBuilder implements OnModuleDestroy {
  private readonly logger = new Logger(GraderImageBuilder.name);
  // Stored grading files never change (a new upload gets a new name), so hashes can be kept
  private readonly zipHashes = new Map<string, string>();

  constructor(
    private readonly entityManager: EntityManager,
    private readonly queue: GraderImageQueueService,
  ) {}

  /** The images a run needs. Throws a GradingError the student can read. */
  private async planForRun(
    config: ResolvedGraderConfig,
    graderFileName: string,
  ): Promise<ImagePlan> {
    if (!isApprovedGraderImage(config.image)) {
      throw unapprovedImage(config.image);
    }
    let zipSha: string | null = null;
    if (config.buildCommand?.trim()) {
      try {
        zipSha = await this.zipSha(graderFileName);
      } catch (err) {
        throw new GradingError(
          "This step's grading file is missing, so its grader image can't be built",
          { cause: err },
        );
      }
    }
    return planImages(config, zipSha);
  }

  /** The build rows for a plan, parent first; empty for the plain platform image. */
  private async rowsFor(
    em: EntityManager,
    plan: ImagePlan,
    graderFileName: string,
  ): Promise<GraderImageBuild[]> {
    const layers = [plan.setup, plan.grader].filter(
      (layer): layer is LayerRecipe => layer !== null,
    );
    const rows: GraderImageBuild[] = [];
    for (const layer of layers) {
      rows.push(
        await upsertBuildRow(
          em,
          layer,
          layer.kind === GraderImageKindEnum.GRADER ? graderFileName : null,
        ),
      );
    }
    return rows;
  }

  /**
   * Whether a run should wait for its image instead of building it in the grading slot.
   * When a layer still needs building this queues the build on the grader-images queue and
   * returns true; the grading job is then delayed and checks again. A failed layer returns
   * false, so the run goes on to fail with the reason.
   */
  async isImagePending(
    em: EntityManager,
    config: ResolvedGraderConfig,
    graderFileName: string,
  ): Promise<boolean> {
    const plan = await this.planForRun(config, graderFileName);
    if (!plan.usesSetupImages) return false;
    const rows = await this.rowsFor(em, plan, graderFileName);
    const docker = getDocker();
    for (const row of rows) {
      if (row.status === GraderImageBuildStatusEnum.READY) {
        if (await imageExists(docker, row.tag)) continue;
      } else if (
        row.status === GraderImageBuildStatusEnum.FAILED &&
        !retryDue(row)
      ) {
        return false;
      }
      // Missing, queued, building or due a retry: build it off the grading slot.
      // The top layer's job builds the ones under it first.
      await this.queue.enqueueBuild(rows[rows.length - 1].tag);
      return true;
    }
    return false;
  }

  /**
   * Which image a run uses, building any missing layer first. Throws a GradingError the
   * student can read if a layer failed to build. A command that failed isn't retried per
   * submission, only when the teacher changes the config or grader or asks for a rebuild;
   * a server-side failure is retried after a short wait.
   */
  async imageForRun(
    em: EntityManager,
    config: ResolvedGraderConfig,
    graderFileName: string,
  ): Promise<RunImageChoice> {
    const plan = await this.planForRun(config, graderFileName);
    if (!plan.usesSetupImages) {
      // Checked in planForRun too; repeated here to narrow the type
      if (!isApprovedGraderImage(config.image)) {
        throw unapprovedImage(config.image);
      }
      const image = platformImageFor(config.image);
      await ensurePlatformImage(getDocker(), image);
      return { tag: image.tag, graderBaked: false, build: null };
    }

    const rows = await this.rowsFor(em, plan, graderFileName);
    const top = rows[rows.length - 1];
    let ready: GraderImageBuild;
    try {
      ready = await this.ensure(em, top, false);
    } catch (err) {
      if (err instanceof GraderImageFailedError) {
        throw new GradingError(
          err.build.retryable
            ? "The grader's image couldn't be built because of a problem on the server. Try submitting again in a few minutes."
            : err.build.kind === GraderImageKindEnum.SETUP
              ? "The grader's setup command failed when its image was built. Your teacher can see why on the grader config."
              : "The grader's build command failed when its image was built. Your teacher can see why on the grader config.",
          { cause: new Error(err.build.error ?? 'Build failed') },
        );
      }
      throw err;
    }
    // Every layer the run stands on counts as used, so pruning keeps them together
    const now = new Date();
    for (const row of rows) row.lastUsedAt = now;
    await em.flush();
    return {
      tag: ready.tag,
      graderBaked: ready.kind === GraderImageKindEnum.GRADER,
      build: ready,
    };
  }

  /**
   * Every image a run stands on, each built if missing: the platform image, then the setup
   * and grader layers when the config has those commands. The playground shell starts a
   * container from any of them to show the image as that step left it.
   */
  async layerImages(
    em: EntityManager,
    config: ResolvedGraderConfig,
    graderFileName: string,
  ): Promise<LayerImages> {
    const plan = await this.planForRun(config, graderFileName);
    // Checked in planForRun too; repeated here to narrow the type
    if (!isApprovedGraderImage(config.image)) {
      throw unapprovedImage(config.image);
    }
    const platform = platformImageFor(config.image);
    await ensurePlatformImage(getDocker(), platform);
    const rows = await this.rowsFor(em, plan, graderFileName);
    const ready: GraderImageBuild[] = [];
    for (const row of rows) {
      try {
        ready.push(await this.ensure(em, row, false));
      } catch (err) {
        if (err instanceof GraderImageFailedError) {
          throw new GradingError(
            err.build.retryable
              ? "The image couldn't be built because of a problem on the server. Try again in a few minutes."
              : err.build.kind === GraderImageKindEnum.SETUP
                ? 'The setup command failed when its image was built. Its log says why.'
                : 'The build command failed when its image was built. Its log says why.',
            { cause: new Error(err.build.error ?? 'Build failed') },
          );
        }
        throw err;
      }
    }
    const now = new Date();
    for (const row of ready) row.lastUsedAt = now;
    await em.flush();
    const setup =
      ready.find((row) => row.kind === GraderImageKindEnum.SETUP) ?? null;
    const grader =
      ready.find((row) => row.kind === GraderImageKindEnum.GRADER) ?? null;
    return {
      platformTag: platform.tag,
      setupTag: setup?.tag ?? null,
      graderTag: grader?.tag ?? null,
      runImage: grader
        ? { tag: grader.tag, graderBaked: true }
        : { tag: setup?.tag ?? platform.tag, graderBaked: false },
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

    if (force) {
      // A rebuild from scratch waits for any normal build of this tag, then runs its own,
      // so it isn't satisfied by the cached build it was meant to replace
      await inFlightBuild(row.tag)?.catch(() => undefined);
      await buildOnce(`${row.tag}#nocache`, () => this.build(row.id, true), {
        lockTag: row.tag,
      });
    } else {
      if (await imageExists(docker, row.tag)) {
        // Built by a job whose row update was lost, or rebuilt by hand
        await this.markReady(em, row);
        return row;
      }
      if (row.status === GraderImageBuildStatusEnum.FAILED && !retryDue(row)) {
        throw new GraderImageFailedError(row);
      }
      await buildOnce(row.tag, () => this.build(row.id, false), {
        isBuilt: () => imageExists(docker, row.tag),
      });
    }

    // The build may have run in another context (another run, the queue or another process)
    await em.refresh(row);
    if (
      row.status !== GraderImageBuildStatusEnum.READY &&
      !force &&
      (await imageExists(docker, row.tag))
    ) {
      // It was missing before, so another build made it, even if this row's update says
      // otherwise (a build that lost a race with it)
      await this.markReady(em, row);
    }
    if (row.status !== GraderImageBuildStatusEnum.READY) {
      throw new GraderImageFailedError(row);
    }
    return row;
  }

  private async markReady(em: EntityManager, row: GraderImageBuild) {
    if (row.status === GraderImageBuildStatusEnum.READY) return;
    row.status = GraderImageBuildStatusEnum.READY;
    row.error = null;
    row.retryable = false;
    await em.flush();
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
    row.retryable = parent.retryable;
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

    const log = new BuildLog();
    const controller = new AbortController();
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    let logSaver: NodeJS.Timeout | undefined;
    let context: string | undefined;

    try {
      row.status = GraderImageBuildStatusEnum.BUILDING;
      row.startedAt = new Date();
      row.finishedAt = null;
      row.error = null;
      row.retryable = false;
      row.log = null;
      row.logTruncated = false;
      row.sizeBytes = null;
      await em.flush();

      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, limits.maxBuildSeconds * 1000);
      // Save the log as it grows, so the build page can follow a long build
      logSaver = setInterval(() => {
        if (!log.changed) return;
        log.changed = false;
        void em
          .fork()
          .nativeUpdate(
            GraderImageBuild,
            { id: buildId, status: GraderImageBuildStatusEnum.BUILDING },
            { log: log.toString(), logTruncated: log.truncated },
          )
          .catch(() => undefined);
      }, LOG_SAVE_INTERVAL_MS);

      context = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-build-'));
      const files = ['Dockerfile'];
      await fs.writeFile(path.join(context, 'Dockerfile'), row.dockerfile);
      if (row.kind === GraderImageKindEnum.GRADER) {
        if (!row.zipFileName) {
          throw new TeacherBuildError(
            'No grading file is recorded for this image; upload the grader again',
          );
        }
        try {
          await fs.copyFile(
            path.join(getGradingFilesDir(), path.basename(row.zipFileName)),
            path.join(context, BUILD_ZIP_NAME),
          );
        } catch {
          throw new TeacherBuildError(
            'The grading file for this image is missing; upload the grader again',
          );
        }
        await fs.writeFile(
          path.join(context, BUILD_EXTRACT_NAME),
          GRADER_EXTRACT_SCRIPT,
        );
        await writeImports(path.join(context, BUILD_IMPORTS_NAME));
        files.push(BUILD_ZIP_NAME, BUILD_EXTRACT_NAME, BUILD_IMPORTS_NAME);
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
            if (err) {
              reject(err);
              return;
            }
            // Docker reports a step that exited non-zero as an error event
            const failed = buildError(output ?? []);
            if (failed) reject(new TeacherBuildError(failed));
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

      const info = await this.inspectBuilt(row.tag);
      const maxBytes = limits.maxImageMb * BYTES_PER_MB;
      if (info.Size > maxBytes) {
        await docker
          .getImage(row.tag)
          .remove()
          .catch(() => {});
        throw new TeacherBuildError(
          `The image is ${Math.ceil(info.Size / BYTES_PER_MB)} MB, over the platform limit of ${limits.maxImageMb} MB`,
        );
      }
      row.status = GraderImageBuildStatusEnum.READY;
      row.sizeBytes = info.Size;
    } catch (err) {
      row.status = GraderImageBuildStatusEnum.FAILED;
      // A timeout or a refused command is the teacher's (or the limit's) to change;
      // anything else came from the server and is tried again
      row.retryable = !timedOut && !(err instanceof TeacherBuildError);
      row.error = (
        timedOut
          ? `The build took longer than ${limits.maxBuildSeconds} seconds (the platform limit)`
          : row.retryable
            ? `The build couldn't finish because of a server problem (${messageOf(err)}). It will be tried again.`
            : messageOf(err)
      ).slice(0, MAX_ERROR_CHARS);
      if (row.retryable) {
        this.logger.error(`Image build ${row.tag} failed`, stackOf(err));
      } else if (!timedOut) {
        this.logger.warn(`Image build ${row.tag} failed: ${row.error}`);
      }
    } finally {
      clearTimeout(timer);
      clearInterval(logSaver);
      if (context) {
        await fs
          .rm(context, { recursive: true, force: true })
          .catch((err: unknown) =>
            this.logger.warn('Could not remove a build context', stackOf(err)),
          );
      }
      row.log = log.toString();
      row.logTruncated = log.truncated;
      row.finishedAt = new Date();
      await em.flush();
    }
  }

  /**
   * The image a build just tagged. A 404 here means Docker was moving the tag (another
   * build of it finishing), not that the build failed, so it is looked up again.
   */
  private async inspectBuilt(tag: string): Promise<Docker.ImageInspectInfo> {
    const docker = getDocker();
    for (let attempt = 1; ; attempt++) {
      try {
        return await docker.getImage(tag).inspect();
      } catch (err) {
        if (dockerStatusCode(err) !== 404 || attempt >= INSPECT_ATTEMPTS) {
          throw err;
        }
        await sleep(INSPECT_RETRY_MS);
      }
    }
  }

  async onModuleDestroy() {
    await closeBuildLock();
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

/** A layer's latest build failed (and isn't due a retry). */
export class GraderImageFailedError extends Error {
  constructor(readonly build: GraderImageBuild) {
    super(
      `Image ${build.tag} failed to build: ${build.error ?? 'unknown error'}`,
    );
    this.name = 'GraderImageFailedError';
  }
}
