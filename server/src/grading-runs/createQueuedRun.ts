import { EntityManager } from '@mikro-orm/postgresql';
import { GradingRun } from './entities/grading-run.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { User } from '../users/entities/user.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from './enums/gradingRunTrigger.enum';
import { currentLogContext } from '../logging/logContext';

/**
 * Persist (without flushing) a new QUEUED run for `submission`, numbered after its
 * previous runs. Used by the API when it queues a job and by the worker when it
 * retries a job whose previous worker died.
 */
export async function createQueuedRun(
  em: EntityManager,
  submission: Submission,
  trigger: GradingRunTriggerEnum,
  options: { graderFileName?: string | null; requestedByUserId?: number } = {},
): Promise<GradingRun> {
  const previous = await em.findOne(
    GradingRun,
    { submission: submission.id },
    { orderBy: { runNumber: 'desc' } },
  );
  const run = em.create(GradingRun, {
    submission,
    runNumber: (previous?.runNumber ?? 0) + 1,
    trigger,
    status: GradingStatusEnum.QUEUED,
    queuedAt: new Date(),
    graderFileName: options.graderFileName ?? null,
    // A worker retrying a crashed run keeps the request that queued it
    requestId: currentLogContext()?.requestId ?? null,
    requestedBy: options.requestedByUserId
      ? em.getReference(User, options.requestedByUserId)
      : null,
  });
  em.persist(run);
  return run;
}
