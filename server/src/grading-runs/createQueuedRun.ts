import { EntityManager } from '@mikro-orm/postgresql';
import { GradingRun } from './entities/grading-run.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { User } from '../users/entities/user.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from './enums/gradingRunTrigger.enum';
import { currentLogContext } from '../logging/logContext';

interface QueuedRunOptions {
  graderFileName?: string | null;
  requestedByUserId?: number;
  /** When it joins the queue, for a delayed run. Now unless set. */
  queuedAt?: Date;
}

/**
 * Persist (without flushing) a new QUEUED run for `submission`, numbered after its
 * previous runs. Used by the API when it queues a job and by the worker when it
 * retries a job whose previous worker died. Needs submission.solution.
 */
export async function createQueuedRun(
  em: EntityManager,
  submission: Submission,
  trigger: GradingRunTriggerEnum,
  options: QueuedRunOptions = {},
): Promise<GradingRun> {
  const [run] = await createQueuedRuns(
    em,
    [submission],
    trigger,
    () => options,
  );
  return run;
}

/** The same for many submissions, in one query. The runs are in the submissions' order. */
export async function createQueuedRuns(
  em: EntityManager,
  submissions: Submission[],
  trigger: GradingRunTriggerEnum,
  optionsFor: (submission: Submission) => QueuedRunOptions,
): Promise<GradingRun[]> {
  if (submissions.length === 0) return [];
  const previous = await em.execute<{ submission_id: number; last: number }[]>(
    `select "submission_id", max("run_number")::int as "last" from "grading_run"
    where "submission_id" in (${submissions.map(() => '?').join(', ')}) group by "submission_id"`,
    submissions.map((submission) => submission.id),
  );
  const lastNumber = new Map(previous.map((r) => [r.submission_id, r.last]));
  // A worker retrying a crashed run keeps the request that queued it
  const requestId = currentLogContext()?.requestId ?? null;
  return submissions.map((submission) => {
    const { graderFileName, requestedByUserId, queuedAt } =
      optionsFor(submission);
    const run = em.create(GradingRun, {
      submission,
      step: submission.solution.step,
      runNumber: (lastNumber.get(submission.id) ?? 0) + 1,
      trigger,
      status: GradingStatusEnum.QUEUED,
      queuedAt: queuedAt ?? new Date(),
      graderFileName: graderFileName ?? null,
      requestId,
      requestedBy: requestedByUserId
        ? em.getReference(User, requestedByUserId)
        : null,
    });
    em.persist(run);
    return run;
  });
}
