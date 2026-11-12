import { promises as fs } from 'fs';
import { getLogger } from '../util/logger';
import { stackOf } from '../util/stackOf';

const logger = getLogger('CleanupWorkspace');

export async function cleanupWorkspace(jobDir: string): Promise<void> {
  try {
    await fs.rm(jobDir, { recursive: true, force: true });
  } catch (err) {
    logger.error(`Failed to cleanup workspace at ${jobDir}`, stackOf(err));
  }
}
