import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getJobTempDir } from '../common/functions/storagePaths';
import { removeOldJobFiles } from './jobTempCleanup';

describe('removeOldJobFiles', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'job-temp-'));
    vi.stubEnv('STORAGE_DIR', root);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('does nothing when there is no folder yet', async () => {
    await expect(removeOldJobFiles()).resolves.toBe(0);
  });

  it('removes folders and files over a day old and keeps newer ones', async () => {
    const dir = getJobTempDir();
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await fs.mkdir(path.join(dir, 'submission-1'), { recursive: true });
    await fs.mkdir(path.join(dir, 'submission-2'));
    await fs.writeFile(path.join(dir, 'lab-session-1-grader.zip'), 'zip');
    await fs.utimes(path.join(dir, 'submission-1'), old, old);
    await fs.utimes(path.join(dir, 'lab-session-1-grader.zip'), old, old);

    await expect(removeOldJobFiles()).resolves.toBe(2);
    await expect(fs.readdir(dir)).resolves.toEqual(['submission-2']);
  });
});
