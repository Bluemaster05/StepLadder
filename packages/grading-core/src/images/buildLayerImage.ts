import type Docker from 'dockerode';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { GRADER_EXTRACT_SCRIPT } from '../run/prepareScript';
import { getLogger } from '../util/logger';
import { stackOf } from '../util/stackOf';
import { GraderImageKindEnum } from './graderImageKind';
import { buildError } from './platformImages';
import { BUILD_EXTRACT_NAME, BUILD_ZIP_NAME } from './recipes';

const logger = getLogger('BuildLayerImage');
const BYTES_PER_MB = 1024 * 1024;

/** Limits on building setup and grader images. Platform admins can change them. */
export interface BuildLimits {
  maxBuildSeconds: number;
  maxBuildMemoryMb: number;
  maxImageMb: number;
}

/** One setup or grader image to build (see planImages). */
export interface LayerBuild {
  tag: string;
  kind: GraderImageKindEnum;
  dockerfile: string;
  /** The grader zip on this machine; a GRADER layer unpacks (and builds) it into the image. */
  graderZip?: string | null;
  /** Extra Docker labels, e.g. to find the image's build record again. */
  labels?: Record<string, string>;
}

export interface BuildLayerOptions {
  limits: BuildLimits;
  /** Build every step again instead of reusing Docker's cache. */
  force?: boolean;
  /** Each piece of the build's output, as it arrives. */
  onLog?: (chunk: string) => void;
}

/**
 * A failure the teacher has to fix: a command exited non-zero, the image is too big, or the
 * grading file is gone. Anything else (Docker unreachable, disk full) is the machine's and
 * is worth trying again.
 */
export class TeacherBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TeacherBuildError';
  }
}

/** The build ran past the platform's time limit and was stopped. */
export class BuildTimeoutError extends Error {
  constructor(readonly limitSeconds: number) {
    super(
      `The build took longer than ${limitSeconds} seconds (the platform limit)`,
    );
    this.name = 'BuildTimeoutError';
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

/**
 * Builds one setup or grader image with Docker, held to the build limits: the time limit,
 * the memory a build may use, and the size of the image it makes (a bigger one is removed).
 * Throws TeacherBuildError or BuildTimeoutError for failures the teacher can act on.
 */
export async function buildLayerImage(
  docker: Docker,
  layer: LayerBuild,
  options: BuildLayerOptions,
): Promise<{ sizeBytes: number }> {
  const { limits } = options;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, limits.maxBuildSeconds * 1000);
  let context: string | undefined;

  try {
    context = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-build-'));
    const files = ['Dockerfile'];
    await fs.writeFile(path.join(context, 'Dockerfile'), layer.dockerfile);
    if (layer.kind === GraderImageKindEnum.GRADER) {
      if (!layer.graderZip) {
        throw new TeacherBuildError(
          'No grading file is recorded for this image; upload the grader again',
        );
      }
      try {
        await fs.copyFile(layer.graderZip, path.join(context, BUILD_ZIP_NAME));
      } catch {
        throw new TeacherBuildError(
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
        t: layer.tag,
        memory,
        memswap: memory,
        cpushares: 512,
        rm: true,
        forcerm: true,
        nocache: options.force ?? false,
        labels: layer.labels ?? {},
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
          if (!isBuildEvent(event) || !options.onLog) return;
          if (event.stream) options.onLog(event.stream);
          else if (event.error) options.onLog(`${event.error}\n`);
          else if (event.status) options.onLog(`${event.status}\n`);
        },
      );
    });

    const info = await docker.getImage(layer.tag).inspect();
    const maxBytes = limits.maxImageMb * BYTES_PER_MB;
    if (info.Size > maxBytes) {
      await docker
        .getImage(layer.tag)
        .remove()
        .catch(() => {});
      throw new TeacherBuildError(
        `The image is ${Math.ceil(info.Size / BYTES_PER_MB)} MB, over the platform limit of ${limits.maxImageMb} MB`,
      );
    }
    return { sizeBytes: info.Size };
  } catch (err) {
    if (timedOut) throw new BuildTimeoutError(limits.maxBuildSeconds);
    throw err;
  } finally {
    clearTimeout(timer);
    if (context) {
      await fs
        .rm(context, { recursive: true, force: true })
        .catch((err: unknown) =>
          logger.warn(`Could not remove a build context\n${stackOf(err)}`),
        );
    }
  }
}
