import { promises as fs } from 'fs';
import { Logger } from '@nestjs/common';
import * as os from 'os';
import * as path from 'path';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  activityLogsOfSubmission,
  ORPHAN_MIN_AGE_MS,
  removeActivityLogs,
  removeOrphanedActivityLogs,
} from './activityLogFiles';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('activity log files', () => {
  let root: string;
  let logs: string;
  let em: MockEntityManager;
  const originalStorageDir = process.env.STORAGE_DIR;

  const save = async (...names: string[]) => {
    await fs.mkdir(logs, { recursive: true });
    for (const name of names) {
      await fs.writeFile(path.join(logs, name), 'log');
    }
  };
  const remaining = async () => (await fs.readdir(logs)).sort();

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'activity-files-'));
    logs = path.join(root, 'activity-logs');
    process.env.STORAGE_DIR = root;
    em = createMockEntityManager();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (originalStorageDir === undefined) {
      delete process.env.STORAGE_DIR;
    } else {
      process.env.STORAGE_DIR = originalStorageDir;
    }
    await fs.rm(root, { recursive: true, force: true });
  });

  it("lists the logs of a submission's runs", async () => {
    em.find.mockResolvedValue([
      { activityFileName: 'run-1.log.gz' },
      { activityFileName: null },
      { activityFileName: 'run-3.log.gz' },
    ]);

    await expect(
      activityLogsOfSubmission(asEntityManager(em), 7),
    ).resolves.toEqual(['run-1.log.gz', 'run-3.log.gz']);
    expect(em.find).toHaveBeenCalledWith(
      GradingRun,
      { submission: 7, activityFileName: { $ne: null } },
      { fields: ['activityFileName'] },
    );
  });

  it('deletes the named logs and nothing else', async () => {
    await save('run-1.log.gz', 'run-2.log.gz');
    await removeActivityLogs(['run-1.log.gz', 'missing.log.gz']);
    expect(await remaining()).toEqual(['run-2.log.gz']);
  });

  it('never leaves the logs folder, whatever the stored name says', async () => {
    await fs.writeFile(path.join(root, 'outside.txt'), 'keep me');
    await save('outside.txt');

    await removeActivityLogs(['../outside.txt']);

    // Only the copy inside the folder is touched
    await expect(
      fs.readFile(path.join(root, 'outside.txt'), 'utf8'),
    ).resolves.toBe('keep me');
    expect(await remaining()).toEqual([]);
  });

  it('logs a failed delete instead of throwing', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    vi.spyOn(fs, 'rm').mockRejectedValueOnce(new Error('busy'));

    await expect(removeActivityLogs(['run-1.log.gz'])).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      'Failed to delete activity log run-1.log.gz',
      expect.stringContaining('busy'),
    );
  });

  describe('removeOrphanedActivityLogs', () => {
    // As if the sweep ran a day after the files were written
    const aDayLater = () => Date.now() + ORPHAN_MIN_AGE_MS + 60_000;

    it('deletes old logs no run points at', async () => {
      await save('run-1.log.gz', 'run-2.log.gz', 'run-3.log.gz');
      em.find.mockResolvedValue([{ activityFileName: 'run-2.log.gz' }]);

      await expect(
        removeOrphanedActivityLogs(asEntityManager(em), aDayLater()),
      ).resolves.toBe(2);
      expect(await remaining()).toEqual(['run-2.log.gz']);
      expect(em.find).toHaveBeenCalledWith(
        GradingRun,
        {
          activityFileName: {
            $in: expect.arrayContaining([
              'run-1.log.gz',
              'run-2.log.gz',
              'run-3.log.gz',
            ]),
          },
        },
        { fields: ['activityFileName'] },
      );
    });

    it('leaves recent logs alone, since a run may still be saving its row', async () => {
      await save('run-9.log.gz');

      await expect(
        removeOrphanedActivityLogs(asEntityManager(em)),
      ).resolves.toBe(0);
      expect(await remaining()).toEqual(['run-9.log.gz']);
      expect(em.find).not.toHaveBeenCalled();
    });

    it('only sweeps logs older than the minimum age', async () => {
      await save('old.log.gz', 'new.log.gz');
      const now = Date.now();
      const longAgo = new Date(now - ORPHAN_MIN_AGE_MS - 60_000);
      await fs.utimes(path.join(logs, 'old.log.gz'), longAgo, longAgo);

      await expect(
        removeOrphanedActivityLogs(asEntityManager(em), now),
      ).resolves.toBe(1);
      expect(await remaining()).toEqual(['new.log.gz']);
    });

    it('ignores anything in the folder that is not a file', async () => {
      await fs.mkdir(path.join(logs, 'subfolder'), { recursive: true });
      await expect(
        removeOrphanedActivityLogs(asEntityManager(em), aDayLater()),
      ).resolves.toBe(0);
      expect(await remaining()).toEqual(['subfolder']);
    });

    it('passes on a folder it cannot read, for the caller to report', async () => {
      vi.spyOn(fs, 'readdir').mockRejectedValueOnce(
        Object.assign(new Error('permission denied'), { code: 'EACCES' }),
      );
      await expect(
        removeOrphanedActivityLogs(asEntityManager(em)),
      ).rejects.toMatchObject({ code: 'EACCES' });
    });

    it('does nothing before any log was saved', async () => {
      await expect(
        removeOrphanedActivityLogs(asEntityManager(em)),
      ).resolves.toBe(0);
      expect(em.find).not.toHaveBeenCalled();
    });

    it('does not query for an empty folder', async () => {
      await save();
      await expect(
        removeOrphanedActivityLogs(asEntityManager(em)),
      ).resolves.toBe(0);
      expect(em.find).not.toHaveBeenCalled();
    });
  });
});
