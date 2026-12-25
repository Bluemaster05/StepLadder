import { randomUUID } from 'crypto';
import path from 'path';

/**
 * Root folder for uploaded submissions and grading files. The API writes here and the
 * grading worker process reads from here, so both must resolve the same folder: set
 * STORAGE_DIR to an absolute path (e.g. a shared volume) when they run on different machines
 * or containers. Defaults to ./storage under the working directory, or ./storage-test for
 * e2e tests so they never touch dev uploads. Kept out of dist/, which builds wipe.
 */
export function getStorageRoot(): string {
  if (process.env.STORAGE_DIR) {
    return path.resolve(process.env.STORAGE_DIR);
  }
  return path.resolve(
    process.env.NODE_ENV === 'test' ? 'storage-test' : 'storage',
  );
}

export function getSubmissionsDir(): string {
  return path.join(getStorageRoot(), 'submissions');
}

export function getGradingFilesDir(): string {
  return path.join(getStorageRoot(), 'gradingfiles');
}

/**
 * Where uploads are streamed while a request is handled. Under the storage root, so moving
 * a kept upload into place is a rename on the same disk.
 */
export function getUploadTempDir(): string {
  return path.join(getStorageRoot(), 'upload-tmp');
}

/**
 * Folders of input files for the run in progress, mounted into grading containers. Under the
 * storage root, not the system temp folder: when the worker itself runs in a container, the
 * host's Docker can only mount paths that exist on the host too.
 */
export function getJobTempDir(): string {
  return path.join(getStorageRoot(), 'job-tmp');
}

/** Saved activity logs, one gzipped file per grading run. */
export function getActivityLogsDir(): string {
  return path.join(getStorageRoot(), 'activity-logs');
}

/** Files teachers attach to an assignment, one folder per assignment. */
export function getAssignmentAttachmentsDir(): string {
  return path.join(getStorageRoot(), 'assignment-attachments');
}

/** Folder holding one assignment's attachments. */
export function getAssignmentAttachmentsFolder(assignmentId: number): string {
  return path.join(getAssignmentAttachmentsDir(), String(assignmentId));
}

/** Grading playground files: each lab's samples, and each lab run's logs and checkpoints. */
export function getLabsDir(): string {
  return path.join(getStorageRoot(), 'labs');
}

/** One lab's sample submissions. */
export function getLabSamplesDir(labId: number): string {
  return path.join(getLabsDir(), String(labId), 'samples');
}

/** One lab run's saved files (activity log, workspace checkpoints). */
export function getLabRunDir(runId: number): string {
  return path.join(getLabsDir(), 'runs', String(runId));
}

/** Images saved for grading runs that allow Docker, one tarball each (see dockerImageCache). */
export function getDockerImagesDir(): string {
  return path.join(getStorageRoot(), 'docker-images');
}

/**
 * A new name for a stored zip. The time alone isn't enough: two uploads in the same
 * millisecond would share a file.
 */
export function uniqueZipName(prefix: string): string {
  return `${prefix}_${Date.now()}-${randomUUID().slice(0, 8)}.zip`;
}
