import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import * as path from 'path';
import { getActivityLogsDir } from '../common/functions/storagePaths';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';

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
          console.error(`Failed to delete activity log ${name}:`, err),
        ),
    ),
  );
}

/**
 * Delete activity logs no run points at any more. Runs also disappear through database
 * cascades (a deleted user or course), which never reach removeActivityLogs.
 */
export async function removeOrphanedActivityLogs(
  em: EntityManager,
): Promise<number> {
  let names: string[];
  try {
    names = await fs.readdir(getActivityLogsDir());
  } catch {
    return 0; // No logs saved yet
  }
  if (names.length === 0) return 0;

  const runs = await em.find(
    GradingRun,
    { activityFileName: { $in: names } },
    { fields: ['activityFileName'] },
  );
  const kept = new Set(runs.map((run) => run.activityFileName));
  const orphans = names.filter((name) => !kept.has(name));
  await removeActivityLogs(orphans);
  return orphans.length;
}
