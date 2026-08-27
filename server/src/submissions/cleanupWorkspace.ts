import { promises as fs } from 'fs';
import * as path from 'path';

export async function cleanupWorkspace(jobDir: string): Promise<void> {
  try {
    await fs.rm(jobDir, { recursive: true, force: true });
  } catch (err) {
    console.error(`Failed to cleanup workspace at ${jobDir}:`, err);
  }
}
