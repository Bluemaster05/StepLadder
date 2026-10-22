import { promises as fs } from 'fs';
import * as path from 'path';
import { Logger } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';

const logger = new Logger('CleanupWorkspace');

export async function cleanupWorkspace(jobDir: string): Promise<void> {
  try {
    await fs.rm(jobDir, { recursive: true, force: true });
  } catch (err) {
    logger.error(`Failed to cleanup workspace at ${jobDir}`, stackOf(err));
  }
}
