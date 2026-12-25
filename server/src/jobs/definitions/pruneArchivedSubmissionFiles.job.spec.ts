import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Submission } from '../../submissions/entities/submission.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../../test-utils/mock-entity-manager';
import {
  archivedSubmissionDryRun,
  archivedSubmissionRetentionDays,
  BATCH_SIZE,
  PruneArchivedSubmissionFilesJob,
} from './pruneArchivedSubmissionFiles.job';

// Which submissions the query picks is covered against Postgres in test/jobs.e2e-spec.ts
describe('PruneArchivedSubmissionFilesJob', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  let root: string;
  let dir: string;
  let em: MockEntityManager;

  const save = (name: string, bytes = 3) =>
    fs.writeFile(path.join(dir, name), Buffer.alloc(bytes));
  const remaining = async () => (await fs.readdir(dir)).sort();
  const run = () =>
    new PruneArchivedSubmissionFilesJob().run(asEntityManager(em), now);

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'archived-files-'));
    dir = path.join(root, 'submissions');
    await fs.mkdir(dir);
    vi.stubEnv('STORAGE_DIR', root);
    vi.stubEnv('ARCHIVED_SUBMISSION_RETENTION_DAYS', '30');
    vi.stubEnv('ARCHIVED_SUBMISSION_DRY_RUN', 'false');
    em = createMockEntityManager();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('deletes the files of the submissions it finds and leaves the rest', async () => {
    await save('1_1_1.zip', 2 * 1024 * 1024);
    await save('1_2_2__essay.pdf');
    await save('9_9_9.zip');
    em.find.mockResolvedValueOnce([
      { id: 1, content: '1_1_1.zip' },
      { id: 2, content: '1_2_2__essay.pdf' },
    ]);

    await expect(run()).resolves.toEqual({ filesDeleted: 2, megabytes: 2 });
    expect(await remaining()).toEqual(['9_9_9.zip']);
  });

  it('looks for courses archived before the retention period', async () => {
    await save('1_1_1.zip');
    await run();
    expect(em.find).toHaveBeenCalledWith(
      Submission,
      expect.objectContaining({
        solution: {
          step: expect.objectContaining({
            assignment: {
              course: {
                archivedAt: { $lt: new Date('2026-11-25T12:00:00Z') },
              },
            },
          }),
        },
      }),
      expect.anything(),
    );
  });

  it('only counts the files in a dry run', async () => {
    vi.stubEnv('ARCHIVED_SUBMISSION_DRY_RUN', undefined);
    await save('1_1_1.zip', 1024 * 1024);
    em.find.mockResolvedValueOnce([{ id: 1, content: '1_1_1.zip' }]);

    await expect(run()).resolves.toEqual({ filesToDelete: 1, megabytes: 1 });
    expect(await remaining()).toEqual(['1_1_1.zip']);
  });

  it('skips files already gone and names outside the folder', async () => {
    await save('1_1_1.zip');
    await fs.writeFile(path.join(root, 'secret.txt'), 'keep');
    em.find.mockResolvedValueOnce([
      { id: 1, content: '5_5_5.zip' },
      { id: 2, content: '../secret.txt' },
      { id: 3, content: '..' },
    ]);

    await expect(run()).resolves.toEqual({ filesDeleted: 0, megabytes: 0 });
    expect(await remaining()).toEqual(['1_1_1.zip']);
    expect(await fs.readdir(root)).toContain('secret.txt');
  });

  it('does nothing before anything is uploaded', async () => {
    await fs.rm(dir, { recursive: true });
    await expect(run()).resolves.toEqual({ filesDeleted: 0, megabytes: 0 });
    expect(em.find).not.toHaveBeenCalled();
  });

  it('continues after a full batch', async () => {
    await save('1_1_1.zip');
    em.find
      .mockResolvedValueOnce(
        Array.from({ length: BATCH_SIZE }, (_, i) => ({
          id: i + 1,
          content: 'gone.zip',
        })),
      )
      .mockResolvedValueOnce([{ id: 900, content: '1_1_1.zip' }]);

    await expect(run()).resolves.toMatchObject({ filesDeleted: 1 });
    expect(em.find).toHaveBeenLastCalledWith(
      Submission,
      expect.objectContaining({ id: { $gt: BATCH_SIZE } }),
      expect.anything(),
    );
  });

  it('deletes what it can, then fails the run when a file could not be deleted', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // unlink refuses a folder
    await fs.mkdir(path.join(dir, '1_1_1.zip'));
    await save('2_2_2.zip');
    em.find.mockResolvedValueOnce([
      { id: 1, content: '1_1_1.zip' },
      { id: 2, content: '2_2_2.zip' },
    ]);

    await expect(run()).rejects.toThrow(
      'Could not delete 1 submission files (1 others were deleted)',
    );
    expect(await remaining()).toEqual(['1_1_1.zip']);
  });

  it('deletes nothing when the retention period is not valid', async () => {
    vi.stubEnv('ARCHIVED_SUBMISSION_RETENTION_DAYS', '0');
    await save('1_1_1.zip');
    await expect(run()).rejects.toThrow('ARCHIVED_SUBMISSION_RETENTION_DAYS');
    expect(em.find).not.toHaveBeenCalled();
  });
});

describe('archived submission settings', () => {
  it.each([
    [undefined, 365],
    ['', 365],
    [' 90 ', 90],
  ])('reads a retention of %j as %d days', (value, days) => {
    expect(
      archivedSubmissionRetentionDays({
        ARCHIVED_SUBMISSION_RETENTION_DAYS: value,
      }),
    ).toBe(days);
  });

  it.each(['0', '-5', '1.5', '30d', '1000000'])(
    'rejects a retention of %j',
    (value) => {
      expect(() =>
        archivedSubmissionRetentionDays({
          ARCHIVED_SUBMISSION_RETENTION_DAYS: value,
        }),
      ).toThrow('whole number of days');
    },
  );

  it.each([
    [undefined, true],
    ['', true],
    ['true', true],
    ['no', true],
    ['false', false],
    ['FALSE', false],
  ])('reads a dry run of %j as %s', (value, dryRun) => {
    expect(
      archivedSubmissionDryRun({ ARCHIVED_SUBMISSION_DRY_RUN: value }),
    ).toBe(dryRun);
  });
});
