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

// [registry[:port]/]name[/name...][:tag][@sha256:digest], lower-case like Docker requires
const IMAGE_REFERENCE =
  /^(?:[a-z0-9.-]+(?::[0-9]+)?\/)?[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/;

/** The images in a dockerImages value: one per line (spaces and commas also separate). */
export function parseDockerImages(value: string | null | undefined): string[] {
  if (!value) return [];
  const images = value
    .split(/[\s,]+/)
    .map((image) => image.trim())
    .filter((image) => image.length > 0);
  return [...new Set(images)];
}

/** Problems with a config's Docker settings, in words a teacher can act on. */
export function checkDockerSettings(values: {
  allowDocker?: boolean;
  dockerImages?: string | null;
  recordActivity?: boolean;
}): string[] {
  const images = parseDockerImages(values.dockerImages);
  if (!values.allowDocker) {
    return images.length > 0
      ? ['Docker images need "Allow Docker" turned on']
      : [];
  }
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
    if (image.length > 255 || !IMAGE_REFERENCE.test(image)) {
      errors.push(`"${image}" is not a valid Docker image name`);
    }
  }
  return errors;
}

/** dockerImages as saved: one image per line, or null for none. */
export function normalizeDockerImages(
  value: string | null | undefined,
): string | null {
  const images = parseDockerImages(value);
  return images.length > 0 ? images.join('\n') : null;
}
