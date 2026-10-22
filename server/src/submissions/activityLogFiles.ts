import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import * as path from 'path';
import { getActivityLogsDir } from '../common/functions/storagePaths';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { Logger } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';

const logger = new Logger('ActivityLogFiles');

/** The saved activity logs of a submission's runs, for deleting with it. */
export async function activityLogsOfSubmission(
  em: EntityManager,
  submissionId: number,
): Promise<string[]> {
  const runs = await em.find(
    GradingRun,
    { submission: submissionId, activityFileName: { $ne: null } },
    { fields: ['activityFileName'] },
  );
  return runs.flatMap((run) =>
    run.activityFileName ? [run.activityFileName] : [],
  );
}

/** Delete saved activity logs. Best effort: a file left behind is swept up later. */
export async function removeActivityLogs(fileNames: string[]): Promise<void> {
  await Promise.all(
    fileNames.map((name) =>
      // Stored names are server-generated; basename keeps a bad value inside the folder
      fs
        .rm(path.join(getActivityLogsDir(), path.basename(name)), {
          force: true,
        })
        .catch((err: unknown) =>
          logger.error(`Failed to delete activity log ${name}`, stackOf(err)),
        ),
    ),
  );
}

/**
 * Logs newer than this are never swept. A run saves its log before its row points at the
 * file, so a recent unreferenced log may belong to a run still finishing (on this worker
 * or another one sharing STORAGE_DIR). Real orphans are just removed a day later.
 */
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

function errorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String(err.code)
    : undefined;
}

/**
 * Delete activity logs no run points at any more. Runs also disappear through database
 * cascades (a deleted user or course), which never reach removeActivityLogs.
 */
export async function removeOrphanedActivityLogs(
  em: EntityManager,
  now = Date.now(),
): Promise<number> {
  const dir = getActivityLogsDir();
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (err) {
    // No logs saved yet; anything else (permissions, I/O) is the caller's to report
    if (errorCode(err) === 'ENOENT') return 0;
    throw err;
  }

  const old: string[] = [];
  for (const name of names) {
    const stat = await fs.stat(path.join(dir, name)).catch(() => null);
    if (stat?.isFile() && now - stat.mtimeMs >= ORPHAN_MIN_AGE_MS) {
      old.push(name);
    }
  }
  if (old.length === 0) return 0;

  const runs = await em.find(
    GradingRun,
    { activityFileName: { $in: old } },
    { fields: ['activityFileName'] },
  );
  const kept = new Set(runs.map((run) => run.activityFileName));
  const orphans = old.filter((name) => !kept.has(name));
  await removeActivityLogs(orphans);
  return orphans.length;
}
