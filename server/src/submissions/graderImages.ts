import type Docker from 'dockerode';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';

export type ApprovedGraderImage = (typeof APPROVED_GRADER_IMAGES)[number];

/**
 * What each approved image actually runs as: the public image plus the tools grading needs
 * (strace, for the activity log). Configs keep saving the public name; runs use the built
 * platform image.
 */
const DOCKERFILES: Record<ApprovedGraderImage, string> = {
  'node:20-bullseye': [
    'FROM node:20-bullseye',
    'RUN apt-get update \\',
    ' && apt-get install -y --no-install-recommends strace \\',
    ' && rm -rf /var/lib/apt/lists/*',
    '',
  ].join('\n'),
};

export interface PlatformImage {
  tag: string;
  dockerfile: string;
}

export function isApprovedGraderImage(
  image: string,
): image is ApprovedGraderImage {
  return APPROVED_GRADER_IMAGES.some((approved) => approved === image);
}

/** The built image for an approved one. The tag changes whenever its Dockerfile does. */
export function platformImageFor(image: ApprovedGraderImage): PlatformImage {
  const dockerfile = DOCKERFILES[image];
  const hash = createHash('sha256').update(dockerfile).digest('hex');
  const name = image.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return { tag: `stepladder-grader-${name}:${hash.slice(0, 12)}`, dockerfile };
}

function getStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const { statusCode } = err;
    return typeof statusCode === 'number' ? statusCode : undefined;
  }
  return undefined;
}

/** The first error Docker reported in a build's progress messages, if any. */
export function buildError(output: unknown[]): string | null {
  for (const message of output) {
    if (typeof message === 'object' && message !== null && 'error' in message) {
      return String(message.error);
    }
  }
  return null;
}

async function buildImage(docker: Docker, image: PlatformImage) {
  const context = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-image-'));
  try {
    await fs.writeFile(path.join(context, 'Dockerfile'), image.dockerfile);
    const stream = await docker.buildImage(
      { context, src: ['Dockerfile'] },
      { t: image.tag },
    );
    await new Promise<void>((resolve, reject) => {
      docker.modem.followProgress(
        stream,
        (err: Error | null, output: unknown[]) => {
          const failure = err?.message ?? buildError(output ?? []);
          if (failure) {
            reject(
              new Error(
                `Building grader image ${image.tag} failed: ${failure}`,
              ),
            );
          } else {
            resolve();
          }
        },
      );
    });
  } finally {
    await fs.rm(context, { recursive: true, force: true });
  }
}

// One build per tag at a time, shared by every run that needs it
const builds = new Map<string, Promise<void>>();

/**
 * Make sure the platform image exists, building it if it doesn't. Nobody has to build it
 * by hand: the worker warms it on startup and any run that finds it missing builds it.
 */
export async function ensurePlatformImage(
  docker: Docker,
  image: PlatformImage,
): Promise<void> {
  try {
    await docker.getImage(image.tag).inspect();
    return;
  } catch (err) {
    if (getStatusCode(err) !== 404) {
      throw err;
    }
  }

  let build = builds.get(image.tag);
  if (!build) {
    build = buildImage(docker, image).finally(() => builds.delete(image.tag));
    builds.set(image.tag, build);
  }
  await build;
}
