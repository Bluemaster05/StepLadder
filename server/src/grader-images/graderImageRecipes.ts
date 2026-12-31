import { createHash } from 'crypto';
import { GRADER_EXTRACT_SCRIPT } from '../submissions/prepareScript';
import {
  isApprovedGraderImage,
  platformImageFor,
} from '../submissions/graderImages';
import {
  CONTAINER_IMPORTS_DIR,
  CONTAINER_JAVASCRIPT_IMPORT,
  IMPORTS_ENV,
  JAVASCRIPT_IMPORT,
} from '../submissions/graderTools';
import { GraderImageKindEnum } from './enums/graderImageBuild.enum';

/** Where a grader image keeps the unpacked (and built) grader zip. */
export const GRADER_IMAGE_DIR = '/opt/stepladder/grader';
/** Build-context names inside a grader image build. */
export const BUILD_ZIP_NAME = 'grader.zip';
export const BUILD_EXTRACT_NAME = 'extract.py';
export const BUILD_IMPORTS_NAME = 'imports';
const BUILD_FILES_DIR = '/tmp/stepladder-build';

// The grader user (node in the Node images); same uid the grading run uses
const GRADER_UID = 1000;
const GRADER_GID = 1000;
const GRADER_USER = 'node';

/** Most a grader zip may unpack to inside a build. Part of the recipe, so kept fixed. */
export const MAX_BUILD_UNZIPPED_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_BUILD_ZIP_ENTRIES = 200_000;

/** Bump to rebuild every setup and grader image (e.g. after changing the Dockerfiles). */
const RECIPE_VERSION = 1;

/**
 * Home folder for a step's build command, kept in the grader image. Runs set HOME=/tmp (a
 * fresh, writable folder) but inherit these variables, so whatever the build installs per
 * user (pip --user, go mod download, npm -g, cargo) is still found when grading, offline.
 */
export const IMAGE_HOME = '/opt/stepladder/home';
const IMAGE_HOME_ENV = [
  `ENV HOME=${IMAGE_HOME} \\`,
  `    PYTHONUSERBASE=${IMAGE_HOME}/.local \\`,
  `    GOPATH=${IMAGE_HOME}/go \\`,
  `    NPM_CONFIG_PREFIX=${IMAGE_HOME}/.npm-global \\`,
  `    CARGO_HOME=${IMAGE_HOME}/.cargo \\`,
  `    PATH=${IMAGE_HOME}/.local/bin:${IMAGE_HOME}/.npm-global/bin:${IMAGE_HOME}/go/bin:${IMAGE_HOME}/.cargo/bin:$PATH`,
];

/** One image to build: what it's built FROM, its Dockerfile, and (grader images) its zip. */
export interface LayerRecipe {
  kind: GraderImageKindEnum;
  tag: string;
  parentTag: string;
  dockerfile: string;
  zipSha256: string | null;
}

/** The config fields that decide which image a run uses. */
export interface ImagePlanConfig {
  image: string;
  setupCommand?: string | null;
  /** Install Docker in the setup image (see graderDocker.ts). */
  allowDocker?: boolean;
  buildCommand?: string | null;
  unwrapSingleFolder: boolean;
}

/**
 * Which image a step's runs use:
 * - no setup or build command: the platform image, grader zip unpacked each run (as before)
 * - a setup command only: the setup image, grader zip still unpacked each run (configs that
 *   allow Docker always have a setup image: Docker is installed in it, before the command)
 * - a build command: a grader image with the zip unpacked and built in, FROM the setup
 *   image when there is one
 */
export interface ImagePlan {
  platformTag: string;
  setup: LayerRecipe | null;
  /** Null without a build command, or when the step has no grading file yet. */
  grader: LayerRecipe | null;
  /** Whether a run needs a build at all. */
  usesSetupImages: boolean;
}

function shortHash(...parts: string[]): string {
  const hash = createHash('sha256');
  for (const part of parts) {
    hash.update(part);
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/** A shell command as one exec-form RUN line: JSON escaping keeps it a single line. */
function runLine(command: string): string {
  return `RUN ${JSON.stringify(['bash', '-e', '-c', command])}`;
}

/**
 * Installs the Docker daemon, CLI and (when the distro has it) Compose from the distro's
 * own packages. Every approved image is Debian or Ubuntu. Debian trixie splits the CLI
 * into docker-cli; Ubuntu packages Compose v2 as docker-compose-v2.
 */
export const DOCKER_INSTALL_COMMAND = [
  'export DEBIAN_FRONTEND=noninteractive',
  'apt-get update',
  'pkgs="docker.io iptables ca-certificates"',
  'has() { apt-cache show "$1" >/dev/null 2>&1; }',
  'if has docker-cli; then pkgs="$pkgs docker-cli"; fi',
  'if has docker-compose-v2; then pkgs="$pkgs docker-compose-v2"; elif has docker-compose; then pkgs="$pkgs docker-compose"; fi',
  'apt-get install -y --no-install-recommends $pkgs',
  'rm -rf /var/lib/apt/lists/*',
  'command -v dockerd',
  'docker --version',
].join('\n');

/**
 * The setup image: Docker when the config allows it, then the setup command (either may
 * be missing, not both).
 */
export function setupRecipe(
  platformTag: string,
  setupCommand: string | null,
  allowDocker = false,
): LayerRecipe {
  // No image home here: setup runs as root and installs system-wide. Pointing root's
  // per-user locations (PYTHONUSERBASE…) into the image home sends system installs (e.g.
  // get-pip) somewhere Python doesn't look. The grader image adds the home for its build.
  const dockerfile = [
    `FROM ${platformTag}`,
    ...(allowDocker ? [runLine(DOCKER_INSTALL_COMMAND)] : []),
    ...(setupCommand ? [runLine(setupCommand)] : []),
    '',
  ].join('\n');
  return {
    kind: GraderImageKindEnum.SETUP,
    tag: `stepladder-setup:${shortHash(String(RECIPE_VERSION), dockerfile)}`,
    parentTag: platformTag,
    dockerfile,
    zipSha256: null,
  };
}

/**
 * The `submission` imports, which Java, C#, C and C++ graders need to compile. Runs mount the
 * current ones over these, so a change to them doesn't rebuild images (it isn't in the tag).
 */
const IMPORTS_STEPS = [
  `COPY ${BUILD_IMPORTS_NAME} ${CONTAINER_IMPORTS_DIR}`,
  `COPY ${BUILD_IMPORTS_NAME}/${JAVASCRIPT_IMPORT} ${CONTAINER_JAVASCRIPT_IMPORT}`,
  `ENV ${Object.entries(IMPORTS_ENV)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ')}`,
];

export function graderRecipe(
  parentTag: string,
  zipSha256: string,
  buildCommand: string,
  unwrapSingleFolder: boolean,
): LayerRecipe {
  const extractArgs = {
    zip: `${BUILD_FILES_DIR}/${BUILD_ZIP_NAME}`,
    dest: GRADER_IMAGE_DIR,
    unwrapSingleFolder,
    maxUnzippedBytes: MAX_BUILD_UNZIPPED_BYTES,
    maxEntries: MAX_BUILD_ZIP_ENTRIES,
    owner: { uid: GRADER_UID, gid: GRADER_GID },
  };
  const dockerfile = [
    `FROM ${parentTag}`,
    // The build command's home, kept in the image (see IMAGE_HOME)
    ...IMAGE_HOME_ENV,
    `RUN mkdir -p ${IMAGE_HOME} && chown -R ${GRADER_UID}:${GRADER_GID} ${IMAGE_HOME}`,
    `COPY ${BUILD_ZIP_NAME} ${BUILD_EXTRACT_NAME} ${BUILD_FILES_DIR}/`,
    `RUN ${JSON.stringify([
      'python3',
      `${BUILD_FILES_DIR}/${BUILD_EXTRACT_NAME}`,
      JSON.stringify(extractArgs),
    ])}`,
    ...IMPORTS_STEPS,
    `USER ${GRADER_USER}`,
    `WORKDIR ${GRADER_IMAGE_DIR}`,
    runLine(buildCommand),
    'USER root',
    'WORKDIR /',
    '',
  ].join('\n');
  return {
    kind: GraderImageKindEnum.GRADER,
    tag: `stepladder-build:${shortHash(
      String(RECIPE_VERSION),
      dockerfile,
      zipSha256,
      GRADER_EXTRACT_SCRIPT,
    )}`,
    parentTag,
    dockerfile,
    zipSha256,
  };
}

/** The images a step's runs need, given its config and its grading file's sha256. */
export function planImages(
  config: ImagePlanConfig,
  zipSha256: string | null,
): ImagePlan {
  if (!isApprovedGraderImage(config.image)) {
    throw new Error(`The grader image "${config.image}" is not approved`);
  }
  const platformTag = platformImageFor(config.image).tag;
  const setupCommand = config.setupCommand?.trim() || null;
  const buildCommand = config.buildCommand?.trim() || null;
  const allowDocker = config.allowDocker ?? false;
  const setup =
    setupCommand || allowDocker
      ? setupRecipe(platformTag, setupCommand, allowDocker)
      : null;
  const grader =
    buildCommand && zipSha256
      ? graderRecipe(
          setup?.tag ?? platformTag,
          zipSha256,
          buildCommand,
          config.unwrapSingleFolder,
        )
      : null;
  return {
    platformTag,
    setup,
    grader,
    usesSetupImages: !!(setupCommand || buildCommand || allowDocker),
  };
}

/** The layer a run uses: the grader image, else the setup image, else none (platform). */
export function topLayer(plan: ImagePlan): LayerRecipe | null {
  return plan.grader ?? plan.setup;
}

/** Whether a tag is a platform image's (see platformImageFor), not a setup or grader build. */
export function isPlatformTag(tag: string): boolean {
  return tag.startsWith('stepladder-grader-');
}
