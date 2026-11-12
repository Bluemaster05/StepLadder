import { promises as fs } from 'fs';
import { captureLogs, resetLoggerFactory } from '../test-utils/captureLogs';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanupWorkspace } from './cleanupWorkspace';

describe('cleanupWorkspace', () => {
  const created: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    resetLoggerFactory();
    for (const dir of created.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('removes the job folder and everything in it', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cleanup-spec-'));
    created.push(dir);
    await fs.mkdir(path.join(dir, 'student', 'nested'), { recursive: true });
    await fs.writeFile(path.join(dir, 'student', 'nested', 'a.txt'), 'hi');

    await cleanupWorkspace(dir);

    await expect(fs.access(dir)).rejects.toThrow();
  });

  it('does nothing when the folder does not exist', async () => {
    const missing = path.join(
      os.tmpdir(),
      `cleanup-spec-missing-${Date.now()}`,
    );
    await expect(cleanupWorkspace(missing)).resolves.toBeUndefined();
  });

  it('logs instead of throwing when removal fails', async () => {
    const failure = new Error('EBUSY');
    const rm = vi.spyOn(fs, 'rm').mockRejectedValue(failure);
    const loggerError = captureLogs().error;

    await expect(cleanupWorkspace('/some/job/dir')).resolves.toBeUndefined();

    expect(rm).toHaveBeenCalledWith('/some/job/dir', {
      recursive: true,
      force: true,
    });
    expect(loggerError).toHaveBeenCalledWith(
      'Failed to cleanup workspace at /some/job/dir',
      failure.stack,
    );
  });
});
