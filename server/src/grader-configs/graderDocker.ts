/**
 * Docker inside grading runs (a config's allowDocker). Runs that allow it start under the
 * Sysbox runtime, which lets a container run its own Docker daemon without --privileged:
 * the container's root is an unprivileged user on the host. The host must have Sysbox
 * installed and GRADER_DOCKER_ENABLED=true set (see agent-docs/config.md).
 */

/** The Docker runtime Sysbox registers on the host. */
export const SYSBOX_RUNTIME = 'sysbox-runc';

/** Most images a config may list in dockerImages. */
export const MAX_DOCKER_IMAGES = 5;

/** Whether this server offers Docker in grading runs (Sysbox is installed on the host). */
export function graderDockerEnabled(): boolean {
  return process.env.GRADER_DOCKER_ENABLED === 'true';
}

/**
 * Largest image dockerImages may list when a run's config snapshot doesn't carry the
 * platform's maxImageMb (the same default as PlatformSettings.maxImageMb).
 */
export const DEFAULT_MAX_DOCKER_IMAGE_MB = 4096;

/** Default disk a Docker run may use outside its in-memory folders (images, containers). */
export const DEFAULT_DOCKER_DISK_MB = 10 * 1024;

/**
 * Most disk one Docker run may use on the host: its root filesystem plus the inner
 * daemon's images and containers. GRADER_DOCKER_DISK_MB overrides the default.
 */
export function graderDockerDiskLimitMb(): number {
  const value = Number(process.env.GRADER_DOCKER_DISK_MB);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_DOCKER_DISK_MB;
}

// [registry[:port]/]name[/name...][:tag], lower-case like Docker requires. No digests: an
// image reaches a run through docker save and docker load, which keep tags but not
// digests, so a run's daemon (with no network) couldn't find `name@sha256:…`.
const IMAGE_REFERENCE =
  /^(?:[a-z0-9.-]+(?::[0-9]+)?\/)?[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*(?::[\w][\w.-]{0,127})?$/;

/** The images in a dockerImages value: one per line (spaces and commas also separate). */
export function parseDockerImages(value: string | null | undefined): string[] {
  if (!value) return [];
  const images = value
    .split(/[\s,]+/)
    .map((image) => image.trim())
    .filter((image) => image.length > 0);
  return [...new Set(images)];
}

/**
 * Problems with a config's Docker settings, in words a teacher can act on. With Docker off
 * the images are ignored (normalizeDockerImages drops them), so a request that only turns
 * Docker off still saves.
 */
export function checkDockerSettings(values: {
  allowDocker?: boolean;
  dockerImages?: string | null;
  recordActivity?: boolean;
}): string[] {
  if (!values.allowDocker) return [];
  const images = parseDockerImages(values.dockerImages);
  const errors: string[] = [];
  if (!graderDockerEnabled()) {
    errors.push(
      'Docker in grading runs is not available on this server (it needs Sysbox on the grading host)',
    );
  }
  if (values.recordActivity) {
    errors.push('Record activity can’t be used together with Docker');
  }
  if (images.length > MAX_DOCKER_IMAGES) {
    errors.push(`At most ${MAX_DOCKER_IMAGES} Docker images can be listed`);
  }
  for (const image of images) {
    if (image.includes('@')) {
      errors.push(
        `"${image}" is pinned by digest; use a tag instead, e.g. postgres:17`,
      );
    } else if (image.length > 255 || !IMAGE_REFERENCE.test(image)) {
      errors.push(`"${image}" is not a valid Docker image name`);
    }
  }
  return errors;
}

/** dockerImages as saved: one image per line, or null for none (always none with Docker off). */
export function normalizeDockerImages(
  value: string | null | undefined,
  allowDocker: boolean,
): string | null {
  if (!allowDocker) return null;
  const images = parseDockerImages(value);
  return images.length > 0 ? images.join('\n') : null;
}
