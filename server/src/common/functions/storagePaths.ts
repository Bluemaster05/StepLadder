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
