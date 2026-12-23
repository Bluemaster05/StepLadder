import { promises as fs } from 'fs';
import * as path from 'path';
import { getJobTempDir } from '../common/functions/storagePaths';

// Longer than any run or playground session, so another process's live folder is never old
const LEFTOVER_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Delete job folders left behind by a process that was killed mid-run. Nothing else empties
 * this folder: unlike the system temp folder, it survives a reboot.
 */
export async function removeOldJobFiles(now = Date.now()): Promise<number> {
  const dir = getJobTempDir();
  const names = await fs.readdir(dir).catch((): string[] => []);
  let removed = 0;
  for (const name of names) {
    const entry = path.join(dir, name);
    const stat = await fs.stat(entry).catch(() => null);
    if (!stat || now - stat.mtimeMs < LEFTOVER_AGE_MS) continue;
    await fs.rm(entry, { recursive: true, force: true });
    removed++;
  }
  return removed;
}
