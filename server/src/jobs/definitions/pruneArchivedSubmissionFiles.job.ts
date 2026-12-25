import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { promises as fs } from 'fs';
import path from 'path';
import { getSubmissionsDir } from '../../common/functions/storagePaths';
import { stackOf } from '../../logging/stackOf';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { Submission } from '../../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { isFileSubmissionType } from '../../submissions/submissionFiles';
import { JobDefinition } from '../jobDefinition';

const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
export const DEFAULT_RETENTION_DAYS = 365;
export const BATCH_SIZE = 500;

const FILE_TYPES =
  Object.values(SubmissionTypeEnum).filter(isFileSubmissionType);

/** ARCHIVED_SUBMISSION_RETENTION_DAYS. A bad value fails the run rather than guessing what to delete. */
export function archivedSubmissionRetentionDays(env = process.env): number {
  const value = env.ARCHIVED_SUBMISSION_RETENTION_DAYS?.trim();
  if (!value) return DEFAULT_RETENTION_DAYS;
  if (!/^[1-9]\d{0,4}$/.test(value)) {
    throw new Error(
      `ARCHIVED_SUBMISSION_RETENTION_DAYS must be a whole number of days from 1 to 99999, not "${value}"`,
    );
  }
  return Number(value);
}

/** Files are only deleted once ARCHIVED_SUBMISSION_DRY_RUN is "false". */
export function archivedSubmissionDryRun(env = process.env): boolean {
  return env.ARCHIVED_SUBMISSION_DRY_RUN?.trim().toLowerCase() !== 'false';
}

async function storedFileNames(dir: string): Promise<Set<string>> {
  try {
    return new Set(await fs.readdir(dir));
  } catch (err) {
    // Nothing uploaded yet
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
      return new Set();
    }
    throw err;
  }
}

/**
 * Deletes the uploaded files (STORAGE_DIR/submissions) of courses that have been archived
 * longer than the retention period. The submission rows stay, with their grades, feedback
 * and written answers. Unarchiving a course restarts its clock.
 */
@Injectable()
export class PruneArchivedSubmissionFilesJob implements JobDefinition {
  readonly key = 'prune-archived-submission-files';
  readonly name = 'Delete archived submission files';
  readonly description =
    'Deletes uploaded submission files from courses archived past the retention period while keeping grades, feedback, written answers, and submission records.';
  readonly defaultEveryMinutes = 24 * 60;

  private readonly logger = new Logger(PruneArchivedSubmissionFilesJob.name);

  async run(
    em: EntityManager,
    now = new Date(),
  ): Promise<Record<string, number>> {
    const dryRun = archivedSubmissionDryRun();
    const cutoff = new Date(
      now.getTime() - archivedSubmissionRetentionDays() * DAY_MS,
    );
    const dir = getSubmissionsDir();
    // Rows keep their file name after the file is gone, so earlier runs' rows match again.
    // One listing skips them without a disk check for each
    const stored = await storedFileNames(dir);

    let files = 0;
    let bytes = 0;
    let failed = 0;
    let lastId = 0;
    while (stored.size > 0) {
      // Queried per batch, so a course unarchived during a long run keeps its remaining files
      const batch = await em.find(
        Submission,
        {
          id: { $gt: lastId },
          content: { $ne: null },
          // A worker may still need the file
          status: {
            $nin: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
          },
          solution: {
            step: {
              submissionType: { type: { $in: FILE_TYPES } },
              assignment: { course: { archivedAt: { $lt: cutoff } } },
            },
          },
        },
        {
          fields: ['content'],
          orderBy: { id: 'asc' },
          limit: BATCH_SIZE,
          disableIdentityMap: true,
        },
      );
      for (const { content } of batch) {
        // Only names from the listing are used, so nothing outside the folder can be deleted.
        // Taking them out of the set counts each file once
        if (!content || !stored.delete(content)) continue;
        const filePath = path.join(dir, content);
        try {
          const { size } = await fs.stat(filePath);
          if (!dryRun) await fs.unlink(filePath);
          files += 1;
          bytes += size;
        } catch (err) {
          failed += 1;
          this.logger.error(
            `Could not remove submission file ${content}`,
            stackOf(err),
          );
        }
      }
      if (batch.length < BATCH_SIZE) break;
      lastId = batch[batch.length - 1].id;
    }

    if (failed > 0) {
      throw new Error(
        `Could not ${dryRun ? 'read' : 'delete'} ${failed} submission files (${files} others ${dryRun ? 'would be' : 'were'} deleted). The app logs list each one.`,
      );
    }
    const megabytes = Math.round(bytes / MB);
    return dryRun
      ? { filesToDelete: files, megabytes }
      : { filesDeleted: files, megabytes };
  }
}
