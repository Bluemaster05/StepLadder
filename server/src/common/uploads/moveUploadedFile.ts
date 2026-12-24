import { promises as fs } from 'fs';

function errorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String(err.code)
    : undefined;
}

/**
 * Moves an upload from the temp folder to `destination`. A rename when both are on the
 * same disk (the usual case, as both live under the storage root), otherwise a copy.
 */
export async function moveUploadedFile(
  file: Pick<Express.Multer.File, 'path'>,
  destination: string,
): Promise<void> {
  try {
    await fs.rename(file.path, destination);
  } catch (err) {
    // EXDEV: STORAGE_DIR points the temp folder and destination at different disks
    if (errorCode(err) !== 'EXDEV') {
      throw err;
    }
    await fs.copyFile(file.path, destination);
    await fs.rm(file.path, { force: true });
  }
}
