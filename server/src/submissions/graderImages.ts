import type Docker from 'dockerode';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  APPROVED_GRADER_IMAGES,
  type ApprovedGraderImage,
} from '../grader-configs/graderImageCatalog';
import {
  buildLockStore,
  type BuildOnceOptions,
  ImageBuildCoordinator,
} from './imageBuildLock';

export type { ApprovedGraderImage };

/** Install packages with apt, leaving no package lists behind. */
function aptInstall(packages: string[]): string[] {
  return [
    'RUN apt-get update \\',
    ` && apt-get install -y --no-install-recommends ${packages.join(' ')} \\`,
    ' && rm -rf /var/lib/apt/lists/*',
  ];
}

/** Add the grader user: `node`, uid/gid 1000, which the run and strace -u expect. */
const ADD_NODE_USER = [
  'RUN groupadd --gid 1000 node \\',
  ' && useradd --uid 1000 --gid node --shell /bin/bash --create-home node',
];

/**
 * Ubuntu 23.04+ images ship an `ubuntu` user holding uid 1000; remove it so the grader
 * user can have that uid.
 */
const REPLACE_UBUNTU_USER = [
  'RUN if id ubuntu >/dev/null 2>&1; then userdel --remove ubuntu; fi',
  ...ADD_NODE_USER,
];

function dockerfile(from: string, ...steps: string[][]): string {
  return [`FROM ${from}`, ...steps.flat(), ''].join('\n');
}

/**
 * What each approved image actually runs as: the public image plus what grading needs
 * (python3, coreutils, strace and a `node` user with uid 1000; see graderImageCatalog).
 * Configs keep saving the public name; runs use the built platform image.
 */
const DOCKERFILES: Record<ApprovedGraderImage, string> = {
  'node:20-bullseye': dockerfile('node:20-bullseye', aptInstall(['strace'])),
  'node:24-trixie': dockerfile('node:24-trixie', aptInstall(['strace'])),
  'python:3.12-slim-trixie': dockerfile(
    'python:3.12-slim-trixie',
    aptInstall(['strace']),
    ADD_NODE_USER,
  ),
  'eclipse-temurin:21-jdk-noble': dockerfile(
    'eclipse-temurin:21-jdk-noble',
    aptInstall(['python3', 'strace']),
    REPLACE_UBUNTU_USER,
  ),
  'mcr.microsoft.com/dotnet/sdk:10.0-noble': dockerfile(
    'mcr.microsoft.com/dotnet/sdk:10.0-noble',
    aptInstall(['python3', 'strace']),
    ['ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1'],
    REPLACE_UBUNTU_USER,
  ),
  'gcc:14-trixie': dockerfile(
    'gcc:14-trixie',
    aptInstall(['python3', 'strace']),
    ADD_NODE_USER,
  ),
  'ubuntu:24.04': dockerfile(
    'ubuntu:24.04',
    aptInstall(['python3', 'strace', 'ca-certificates']),
    REPLACE_UBUNTU_USER,
  ),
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

// One build per tag at a time: shared by every run (and image job) in this process, and
// locked in Redis so the other processes wait for it too
const coordinator = new ImageBuildCoordinator(buildLockStore);

/**
 * Run `build` for this tag unless a build of it is already running, here or in another
 * process, in which case wait for that one. Pass `isBuilt` so a caller that waited for
 * another process doesn't build the image again. Used for platform, setup and grader
 * images alike.
 */
export function buildOnce(
  tag: string,
  build: () => Promise<void>,
  options?: BuildOnceOptions,
): Promise<void> {
  return coordinator.buildOnce(tag, build, options);
}

/** The build of this tag running in this process, if any. */
export function inFlightBuild(tag: string): Promise<void> | undefined {
  return coordinator.inFlight(tag);
}

/** Whether the image is in the local image store. */
export async function imageExists(
  docker: Docker,
  tag: string,
): Promise<boolean> {
  try {
    await docker.getImage(tag).inspect();
    return true;
  } catch (err) {
    if (getStatusCode(err) === 404) {
      return false;
    }
    throw err;
  }
}

/**
 * Make sure the platform image exists, building it if it doesn't. Nobody has to build it
 * by hand: the worker warms it on startup and any run that finds it missing builds it.
 */
export async function ensurePlatformImage(
  docker: Docker,
  image: PlatformImage,
): Promise<void> {
  if (await imageExists(docker, image.tag)) {
    return;
  }
  await buildOnce(image.tag, () => buildImage(docker, image), {
    isBuilt: () => imageExists(docker, image.tag),
  });
}

export { getStatusCode as dockerStatusCode };
