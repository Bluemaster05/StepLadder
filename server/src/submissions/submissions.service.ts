import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager, LockMode, wrap } from '@mikro-orm/postgresql';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { CheckoffStepDto } from './dto/checkoff-step.dto';
import { Solution } from './entities/solution.entity';
import { Submission } from './entities/submission.entity';
import { UsersService } from '../users/users.service';
import { StepsService } from '../steps/steps.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { CoursesService } from '../courses/courses.service';
import {
  ARCHIVED_COURSE_MESSAGE,
  assertCourseNotArchived,
} from '../courses/archivedCourse';
import { hasRole, isAdminOnly, Role } from '../users/enums/role.enum';
import { stackOf } from '../logging/stackOf';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { closedMessage } from '../assignments/assignment-closing.rule';
import {
  onAlias,
  openToStudents,
} from '../assignments/assignment-opening.rule';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { effectiveMaxAttempts } from '../steps/step-completion.rule';
import {
  cooldownEndsAt,
  formatWait,
  gradingStartsAt,
} from './submission-timing.rule';
import { StepCompletionService } from './step-completion.service';
import {
  createQueuedRun,
  createQueuedRuns,
} from '../grading-runs/createQueuedRun';
import type { GradingJobData } from './types/GradingJobData';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { Step } from '../steps/entities/step.entity';
import { User } from '../users/entities/user.entity';
import {
  FINAL_GRADING_STATUSES,
  GradingStatusEnum,
  IN_PROGRESS_GRADING_STATUSES,
} from './enums/gradingStatus.enum';
import { GradingStatusResponseDto } from './dto/grading-status-response.dto';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import {
  activityLogsOfSubmission,
  removeActivityLogs,
} from './activityLogFiles';
import { BYTES_PER_MB } from '../common/uploads/zip-upload.interceptor';
import {
  assertAnswerNotEmpty,
  assertFileFitsStep,
  isFileSubmissionType,
  originalSubmissionFileName,
  submissionFileMimeType,
} from './submissionFiles';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { getSubmissionsDir } from '../common/functions/storagePaths';
import { promises as fs } from 'fs';
import path from 'path';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';
import { queuePositions } from '../common/functions/queuePositions';
import {
  readZipFile,
  readZipTree,
  type ZipFileContent,
  type ZipTree,
} from '../common/zip/zipArchive';
import { EventNotificationsService } from '../notifications/event-notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';
import { graderStatesOf } from '../steps/stepGraderStates';
import { endHold, holdAttempt } from './attemptHold';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';

export const MAX_STATUS_IDS_PER_REQUEST = 100;

const ALREADY_CLAIMED =
  'This submission was just queued for grading again by someone else';
const UPLOAD_GONE =
  'This submission cannot be re-run because its uploaded file was deleted';
const GRADER_NOT_CHECKED =
  // COPY-AUDIT: claude-opus
  'This submission cannot be re-run until the grader passes the grader check. You can still grade it by hand.';
const GRADING_UNAVAILABLE =
  'Grading is currently unavailable. Please try again later.';
const NOT_SCHEDULED = 'This submission is no longer held by a grading delay.';

interface StoredUpload {
  filePath: string;
  fileName: string;
  mimeType: string;
}

@Injectable()
export class SubmissionsService {
  private readonly logger = new Logger(SubmissionsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly stepsService: StepsService,
    private readonly submissionStorageService: SubmissionStorageService,
    private readonly solutionService: SolutionService,
    private readonly CoursesService: CoursesService,
    private readonly gradingQueueService: GradingQueueService,
    private readonly assignmentsService: AssignmentsService,
    private readonly stepCompletionService: StepCompletionService,
    private readonly notificationsService: NotificationsService,
    private readonly similarityQueue: SimilarityQueueService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  async create(
    createSubmissionDto: CreateSubmissionDto,
    userPayload: JwtPayload,
    file?: Express.Multer.File,
  ) {
    const user = await this.usersService.findOne(userPayload.id);
    const step = await this.stepsService.findOne(
      createSubmissionDto.step_id,
      userPayload,
    );
    const assignment = await this.assignmentsService.findOne(
      step.assignment.id,
      userPayload,
    );
    assertCourseNotArchived(assignment.course);
    const closed = closedMessage(assignment);
    const isSequential =
      assignment.stepProgressionMode === StepProgressionModeEnum.SEQUENTIAL;
    // Teachers and TAs test any step, whatever its order, closed or not, without its waits
    const isStaff =
      isAdminOnly(userPayload) ||
      (await this.assignmentsService.isCourseStaff(assignment, userPayload));
    if ((closed || isSequential) && !isStaff) {
      if (closed) throw new ConflictException(closed);
      const isUnlocked = await this.stepsService.isStepUnlocked(
        userPayload,
        step,
        assignment,
      );
      if (!isUnlocked) {
        throw new ConflictException(
          `You must complete the previous steps before accessing this step`,
        );
      }
    }

    const waitsForCheck =
      step.gradingType.type === GradingTypeEnum.AUTOGRADE &&
      !(await this.checkedStepIds([step.id])).has(step.id);
    const { solution, submission, run } = await this.saveSubmission(
      step,
      user,
      userPayload,
      createSubmissionDto,
      file,
      isStaff,
      waitsForCheck,
    );

    if (run) {
      try {
        await this.enqueueGrading(submission, step, run, run.queuedAt);
      } catch (err) {
        // Roll back so the student isn't left with an ungraded submission
        // that blocks every future attempt.
        this.logger.error('Failed to queue grading job', stackOf(err));
        if (!submission.isOnHold) solution.attempts -= 1;
        this.em.remove(run);
        this.em.remove(submission);
        await this.em.flush();
        throw new ServiceUnavailableException(GRADING_UNAVAILABLE);
      }
    }

    if (step.similarityCheckEnabled) this.similarityQueue.queueScan(step.id);
    // Now rather than when a worker first looks, which a grading delay can put off for days
    if (submission.isOnHold) {
      await this.eventNotifications.notifyGradingHeld(submission.id);
    }

    // Using the last attempt finishes the step and unlocks the next one
    await this.stepCompletionService.evaluateStepCompletion(solution);

    return await this.findOne(submission.id, userPayload);
  }

  /**
   * Saves a submission, counting the attempt. One at a time per student and step: a double
   * click, or requests sent together, would otherwise all pass the attempt and pending
   * checks before any of them is saved.
   */
  private async saveSubmission(
    step: Step,
    user: User,
    userPayload: JwtPayload,
    createSubmissionDto: CreateSubmissionDto,
    file: Express.Multer.File | undefined,
    isStaff: boolean,
    waitsForCheck: boolean,
  ): Promise<{
    solution: Solution;
    submission: Submission;
    run: GradingRun | null;
  }> {
    return await this.em.transactional(async (em) => {
      await em.execute('select pg_advisory_xact_lock(hashtextextended(?, 0))', [
        `submission:${step.id}:${user.id}`,
      ]);
      const now = new Date();
      let solution = await this.solutionService.findByStepIdAndUserId(
        step.id,
        user.id,
      );

      const maxAttempts = effectiveMaxAttempts(step, solution);
      if (!isAdminOnly(userPayload) && maxAttempts != null) {
        const usedAttempts = solution?.attempts ?? 0;
        if (usedAttempts >= maxAttempts) {
          // Shown to the student as-is
          const limit = Number(maxAttempts);
          throw new ConflictException(
            limit <= 0
              ? 'This step does not accept submissions.'
              : `You've used all ${limit} ${limit === 1 ? 'attempt' : 'attempts'} for this step.`,
          );
        }
      }

      if (solution && !isAdminOnly(userPayload)) {
        const pendingSubmission = await em.findOne(Submission, {
          solution: solution.id,
          status: { $in: IN_PROGRESS_GRADING_STATUSES },
        });

        if (pendingSubmission) {
          throw new ConflictException(
            'Your last submission for this step has not been graded yet. Wait for it to finish before submitting again.',
          );
        }

        if (step.resubmitCooldownMinutes && !isStaff) {
          const latest = await em.findOne(
            Submission,
            { solution: solution.id },
            { orderBy: { createdAt: 'desc', id: 'desc' } },
          );
          const endsAt = cooldownEndsAt(
            step,
            latest?.createdAt,
            now,
            solution.cooldownResetAt,
          );
          if (endsAt) {
            throw new ConflictException(
              `You can submit again in ${formatWait(endsAt.getTime() - now.getTime())}.`,
            );
          }
        }
      }

      if (step.gradingType.type === GradingTypeEnum.NONE) {
        throw new ConflictException(
          `Submissions cannot be created for steps with grading type NONE`,
        );
      }

      assertFileFitsStep(step.submissionType.type, file);
      assertAnswerNotEmpty(
        step.submissionType.type,
        createSubmissionDto.content,
      );

      if (file) {
        // The upload was already cut off at the platform maximum; this is the step's own cap
        const platform = await getPlatformSettings(em);
        const limitMb = Math.min(step.maxUploadMb, platform.maxUploadMb);
        if (file.size > limitMb * BYTES_PER_MB) {
          throw new PayloadTooLargeException(
            `This step accepts uploads of at most ${limitMb} MB`,
          );
        }
      }

      if (
        step.gradingType.type === GradingTypeEnum.AUTOGRADE &&
        !step.gradingFileName
      ) {
        throw new ConflictException(
          'This step has no grader yet. Contact your instructor.',
        );
      }

      if (!solution) {
        solution = await this.solutionService.create(step, user);
      }

      let content = createSubmissionDto.content ?? '';

      if (file) {
        //Save file, get path, and save path in content
        content = await this.submissionStorageService.saveFile(
          file,
          createSubmissionDto.step_id,
          userPayload.id,
          step.submissionType.type,
        );
      }
      solution.attempts = (solution.attempts ?? 0) + 1;

      const isAutograde = step.gradingType.type === GradingTypeEnum.AUTOGRADE;
      const queueAt = isStaff ? now : gradingStartsAt(step, now);
      const queuedAt = isAutograde ? queueAt : null;
      const submission = em.create(Submission, {
        content,
        solution,
        grade: null,
        feedback_html: '',
        status: isAutograde
          ? GradingStatusEnum.QUEUED
          : GradingStatusEnum.AWAITING_REVIEW,
        gradingQueuedAt: queuedAt,
      });
      if (waitsForCheck) holdAttempt(submission);
      em.persist([solution, submission]);
      await em.flush();

      // Committed with the submission, and before its job is queued, so a worker finds both
      const run = queuedAt
        ? await createQueuedRun(
            em,
            submission,
            GradingRunTriggerEnum.SUBMISSION,
            { graderFileName: step.gradingFileName, queuedAt },
          )
        : null;
      await em.flush();
      return { solution, submission, run };
    });
  }

  private async enqueueGrading(
    submission: Submission,
    step: Step,
    run: GradingRun,
    queueAt?: Date,
  ) {
    if (!step.gradingFileName) {
      throw new ConflictException(
        `No grading file configured for step id ${step.id}`,
      );
    }
    const job = await this.gradingQueueService.queue.add(
      'grading',
      this.gradingJob(submission, step, step.gradingFileName, run),
      // Held back by the step's grading delay, which re-runs skip
      { delay: queueAt ? Math.max(0, queueAt.getTime() - Date.now()) : 0 },
    );
    run.jobId = job.id ?? null;
    await this.em.flush();
  }

  /** Grade a submission now instead of when its step's grading delay ends. */
  async startGrading(id: number, user: JwtPayload): Promise<void> {
    const submission = await this.findOne(id, user);
    await this.em.populate(submission, [
      'solution.step.submissionType',
      'solution.step.assignment.course',
    ]);
    const { step } = submission.solution;
    assertCourseNotArchived(step.assignment.course);

    const { run, delayedUntil } = await this.em.transactional(async (em) => {
      await em.refresh(submission, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const now = new Date();
      const delayedUntil = submission.gradingQueuedAt;
      const run =
        submission.status === GradingStatusEnum.QUEUED &&
        delayedUntil &&
        delayedUntil > now
          ? await em.findOne(
              GradingRun,
              { submission: submission.id, status: GradingStatusEnum.QUEUED },
              { orderBy: { runNumber: 'desc' } },
            )
          : null;
      if (!run || !delayedUntil) throw new ConflictException(NOT_SCHEDULED);
      wrap(submission).assign({ gradingQueuedAt: now });
      wrap(run).assign({ queuedAt: now });
      return { run, delayedUntil };
    });

    try {
      const isQueued =
        run.jobId != null &&
        (await this.gradingQueueService.queue.startNow(run.jobId));
      if (!isQueued) await this.enqueueGrading(submission, step, run);
    } catch (err) {
      this.logger.error('Failed to start a delayed grading job', stackOf(err));
      // Its job still starts when the delay ends
      const stillQueued = { status: GradingStatusEnum.QUEUED };
      await this.em.nativeUpdate(
        Submission,
        { id: submission.id, ...stillQueued },
        { gradingQueuedAt: delayedUntil },
      );
      await this.em.nativeUpdate(
        GradingRun,
        { id: run.id, ...stillQueued },
        { queuedAt: delayedUntil },
      );
      throw new ServiceUnavailableException(GRADING_UNAVAILABLE);
    }
  }

  /**
   * Saves a grade given by a person, which always wins over the autograder: a run still
   * waiting is dropped, and one already running keeps its result to itself (see
   * GradingWorker.isSuperseded). The lock makes a worker about to start or finish wait for
   * this, or this for the worker.
   */
  private async saveHandGrade(
    submission: Submission,
    grade: { grade: number; feedback_html?: string; gradedBy: User | null },
  ): Promise<void> {
    const waiting = await this.em.transactional(async (em) => {
      await em.refresh(submission, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const runs =
        submission.status === GradingStatusEnum.QUEUED
          ? await em.find(GradingRun, {
              submission: submission.id,
              status: GradingStatusEnum.QUEUED,
            })
          : [];
      const jobIds = runs.map((run) => run.jobId);
      runs.forEach((run) => em.remove(run));
      if (submission.isOnHold) {
        await em.populate(submission, ['solution']);
        endHold(submission);
      }
      wrap(submission).assign({
        ...grade,
        status: GradingStatusEnum.GRADED,
        gradingError: null,
        gradingFinishedAt: new Date(),
      });
      await em.flush();
      return jobIds;
    });
    for (const jobId of waiting) {
      if (!jobId) continue;
      try {
        await this.gradingQueueService.queue.drop(jobId);
      } catch (err) {
        // The worker skips it: the submission isn't waiting for a grade any more
        this.logger.warn(
          `Could not remove grading job ${jobId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /** Needs step.submissionType. */
  private gradingJob(
    submission: Submission,
    step: Step,
    gradingFileName: string,
    run: GradingRun,
  ): GradingJobData {
    return {
      type: step.submissionType.type,
      content: submission.content ?? '',
      instructorCodeName: gradingFileName,
      submissionId: submission.id,
      runId: run.id,
      requestId: run.requestId ?? undefined,
    };
  }

  /** The steps, of these, whose grader passed the grader check as it is now. */
  private async checkedStepIds(stepIds: number[]): Promise<Set<number>> {
    const states = await graderStatesOf(this.em, [...new Set(stepIds)]);
    return new Set(
      [...states]
        .filter(([, state]) => state === StepGraderStateEnum.READY)
        .map(([id]) => id),
    );
  }

  /** Why a submission can't be re-run, or null when it can. Needs solution.step.gradingType and assignment.course. */
  private async rerunRefusal(
    submission: Submission,
    checkedSteps: Set<number>,
  ): Promise<string | null> {
    const step = submission.solution.step;
    if (step.assignment?.course?.archivedAt) {
      return ARCHIVED_COURSE_MESSAGE;
    }
    const { gradingType } = step;
    if (gradingType.type !== GradingTypeEnum.AUTOGRADE) {
      return `Only submissions for autograded steps can be re-run`;
    }
    if (!FINAL_GRADING_STATUSES.includes(submission.status)) {
      return `Only graded or failed submissions can be re-run (current status: ${submission.status})`;
    }
    // It would wait with its grade out of date
    if (!checkedSteps.has(step.id)) return GRADER_NOT_CHECKED;
    // Grading it anyway would fail and replace the grade with an error
    if (await this.isUploadGone(submission)) return UPLOAD_GONE;
    return null;
  }

  /** Whether the submission's uploaded file was deleted, e.g. by the archived course cleanup. */
  private async isUploadGone(submission: Submission): Promise<boolean> {
    const { type } = submission.solution.step.submissionType;
    if (!isFileSubmissionType(type) || !submission.content) return false;
    const fileName = path.basename(submission.content);
    try {
      await fs.access(path.join(getSubmissionsDir(), fileName));
      return false;
    } catch {
      return true;
    }
  }

  /**
   * Re-run the autograder for a finished submission, e.g. after the grader changed.
   * The student's attempt count is not changed.
   */
  async regrade(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    await this.requeueSubmission(submission, user);
    return await this.findOne(submission.id, user);
  }

  /**
   * Queue a new grading run for a submission that is graded or whose grading failed,
   * using the step's current grader. The student's attempt count is not changed, and
   * the old grade stays until the new run replaces it. The caller must already have
   * checked that `user` is staff for the submission's course.
   */
  async requeueSubmission(
    submission: Submission,
    user: JwtPayload,
  ): Promise<GradingRun> {
    await this.em.populate(submission, [
      'solution.step.gradingType',
      'solution.step.submissionType',
      'solution.step.assignment.course',
    ]);
    const step = submission.solution.step;
    assertCourseNotArchived(step.assignment?.course);

    const refusal = await this.rerunRefusal(
      submission,
      await this.checkedStepIds([step.id]),
    );
    if (refusal) throw new ConflictException(refusal);

    const previous = {
      status: submission.status,
      gradingError: submission.gradingError,
      gradingQueuedAt: submission.gradingQueuedAt,
      gradingStartedAt: submission.gradingStartedAt,
      gradingFinishedAt: submission.gradingFinishedAt,
    };
    const queued = {
      status: GradingStatusEnum.QUEUED,
      gradingError: null,
      gradingQueuedAt: new Date(),
      gradingStartedAt: null,
      gradingFinishedAt: null,
    };
    // Claim the submission in one statement, so two re-runs requested at the same time
    // can't both queue it: only the first still finds it graded or failed
    const claimed = await this.em.nativeUpdate(
      Submission,
      { id: submission.id, status: { $in: FINAL_GRADING_STATUSES } },
      queued,
    );
    if (claimed === 0) {
      throw new ConflictException(ALREADY_CLAIMED);
    }
    wrap(submission).assign(queued);

    let run: GradingRun | undefined;
    try {
      run = await createQueuedRun(
        this.em,
        submission,
        GradingRunTriggerEnum.REGRADE,
        { graderFileName: step.gradingFileName, requestedByUserId: user.id },
      );
      await this.em.flush();
      await this.enqueueGrading(submission, step, run);
    } catch (err) {
      this.logger.error('Failed to queue re-grade job', stackOf(err));
      if (run) this.em.remove(run);
      wrap(submission).assign(previous);
      await this.em.flush();
      // The claim was written outside the unit of work, so undo it the same way
      await this.em.nativeUpdate(Submission, { id: submission.id }, previous);
      if (err instanceof ConflictException) {
        throw err;
      }
      throw new ServiceUnavailableException(GRADING_UNAVAILABLE);
    }
    return run;
  }

  /**
   * The same as requeueSubmission for many submissions, in a handful of queries however many
   * there are. Ones that can't be re-run are skipped, with the reason. The caller must already
   * have checked that `user` is staff for their courses.
   */
  async requeueSubmissions(
    submissions: Submission[],
    user: JwtPayload,
  ): Promise<{
    requeued: number;
    skipped: { submissionId: number; reason: string }[];
  }> {
    await this.em.populate(submissions, [
      'solution.step.gradingType',
      'solution.step.submissionType',
      'solution.step.assignment.course',
    ]);
    const reasons = new Map<number, string>();
    const checkedSteps = await this.checkedStepIds(
      submissions.map(({ solution }) => solution.step.id),
    );
    const eligible: { submission: Submission; gradingFileName: string }[] = [];
    for (const submission of submissions) {
      const { step } = submission.solution;
      const refusal = await this.rerunRefusal(submission, checkedSteps);
      if (refusal) {
        reasons.set(submission.id, refusal);
      } else if (!step.gradingFileName) {
        reasons.set(
          submission.id,
          `No grading file configured for step id ${step.id}`,
        );
      } else {
        const { gradingFileName } = step;
        eligible.push({ submission, gradingFileName });
      }
    }

    let queued: { submission: Submission; run: GradingRun }[] = [];
    try {
      queued = await this.queueReruns(eligible, user);
    } catch (err) {
      this.logger.error('Failed to queue re-grade jobs', stackOf(err));
      for (const { submission } of eligible) {
        reasons.set(submission.id, GRADING_UNAVAILABLE);
      }
    }
    const done = new Set(queued.map(({ submission }) => submission.id));
    return {
      requeued: done.size,
      skipped: submissions
        .filter(({ id }) => !done.has(id))
        .map(({ id }) => ({
          submissionId: id,
          reason: reasons.get(id) ?? ALREADY_CLAIMED,
        })),
    };
  }

  /** All of them or, when it throws, none. Ones someone else just re-ran are left out. */
  private async queueReruns(
    eligible: { submission: Submission; gradingFileName: string }[],
    user: JwtPayload,
  ): Promise<{ submission: Submission; run: GradingRun }[]> {
    if (eligible.length === 0) return [];
    // Committed before the jobs are added, so a worker never gets a job whose run isn't there
    const claimed = await this.em.transactional(async (em) => {
      const ids = await this.claimForRerun(
        em,
        eligible.map(({ submission }) => submission.id),
      );
      const rows = eligible.filter(({ submission }) => ids.has(submission.id));
      const files = new Map(
        rows.map((row) => [row.submission.id, row.gradingFileName]),
      );
      const runs = await createQueuedRuns(
        em,
        rows.map(({ submission }) => submission),
        GradingRunTriggerEnum.REGRADE,
        ({ id }) => ({
          graderFileName: files.get(id),
          requestedByUserId: user.id,
        }),
      );
      return rows.map((row, i) => ({ ...row, run: runs[i] }));
    });
    if (claimed.length === 0) return [];

    try {
      const jobs = await this.gradingQueueService.queue.addBulk(
        claimed.map(({ submission, gradingFileName, run }) => ({
          name: 'grading',
          data: this.gradingJob(
            submission,
            submission.solution.step,
            gradingFileName,
            run,
          ),
        })),
      );
      claimed.forEach(({ run }, i) => (run.jobId = jobs[i].id ?? null));
    } catch (err) {
      await this.undoReruns(claimed);
      throw err;
    }
    await this.em.flush();
    return claimed;
  }

  /**
   * Mark graded or failed submissions as queued in one statement, and return the ids that
   * were. The loaded entities keep their old state, for undoReruns.
   */
  private async claimForRerun(
    em: EntityManager,
    ids: number[],
  ): Promise<Set<number>> {
    const now = new Date();
    const marks = (values: unknown[]) => values.map(() => '?').join(', ');
    const rows = await em.execute<{ id: number }[]>(
      `update "submission" set "status" = ?, "grading_error" = null, "grading_queued_at" = ?,
        "grading_started_at" = null, "grading_finished_at" = null, "updated_at" = ?
      where "id" in (${marks(ids)}) and "status" in (${marks(FINAL_GRADING_STATUSES)})
      returning "id"`,
      [GradingStatusEnum.QUEUED, now, now, ...ids, ...FINAL_GRADING_STATUSES],
    );
    return new Set(rows.map((row) => row.id));
  }

  /** Put claimed submissions back as they were loaded, and drop their unused runs. */
  private async undoReruns(
    claimed: { submission: Submission; run: GradingRun }[],
  ) {
    const em = this.em.fork();
    await em.transactional(async (em) => {
      await em.nativeDelete(GradingRun, {
        id: { $in: claimed.map(({ run }) => run.id) },
      });
      for (const { submission } of claimed) {
        await em.nativeUpdate(
          Submission,
          { id: submission.id },
          {
            status: submission.status,
            gradingError: submission.gradingError,
            gradingQueuedAt: submission.gradingQueuedAt,
            gradingStartedAt: submission.gradingStartedAt,
            gradingFinishedAt: submission.gradingFinishedAt,
          },
        );
      }
    });
  }

  /**
   * Submissions the user may see the grading status of: the ones they may open, plus any
   * for platform admins.
   */
  private statusVisibleSubmissionsQuery(user: JwtPayload) {
    return hasRole(user, Role.PLATFORM_ADMIN)
      ? this.submissionsQuery()
      : this.visibleSubmissionsQuery(user);
  }

  async getGradingStatus(
    id: number,
    user: JwtPayload,
  ): Promise<GradingStatusResponseDto> {
    const submission = await this.statusVisibleSubmissionsQuery(user)
      .andWhere({ 's.id': id })
      .getSingleResult();
    if (!submission) {
      throw new NotFoundException(`Submission with id ${id} not found`);
    }
    const [status] = await this.toGradingStatuses([submission]);
    return status;
  }

  /** Batch lookup for polling many submissions at once. Unknown or hidden ids are left out. */
  async getGradingStatuses(
    ids: number[],
    user: JwtPayload,
  ): Promise<GradingStatusResponseDto[]> {
    if (ids.length === 0) {
      return [];
    }
    const submissions = await this.statusVisibleSubmissionsQuery(user)
      .andWhere({ 's.id': { $in: ids } })
      .orderBy({ 's.id': 'asc' })
      .getResult();
    return this.toGradingStatuses(submissions);
  }

  private async toGradingStatuses(
    submissions: Submission[],
  ): Promise<GradingStatusResponseDto[]> {
    const positions = await queuePositions(
      this.em,
      'grading_run',
      submissions
        .filter((s) => s.status === GradingStatusEnum.QUEUED)
        .map((s) => s.id),
      'submission_id',
    );
    const now = new Date();
    return submissions.map((s) =>
      this.toGradingStatus(s, now, positions.get(s.id) ?? null),
    );
  }

  private toGradingStatus(
    submission: Submission,
    now: Date,
    queuePosition: number | null,
  ): GradingStatusResponseDto {
    const submittedAt = submission.createdAt ?? now;
    const queuedAt = submission.gradingQueuedAt ?? null;
    const startedAt = submission.gradingStartedAt ?? null;
    const finishedAt = submission.gradingFinishedAt ?? null;
    const msBetween = (from: Date, to: Date) =>
      Math.max(0, to.getTime() - from.getTime());

    return {
      submissionId: submission.id,
      status: submission.status,
      isFinal: FINAL_GRADING_STATUSES.includes(submission.status),
      grade: submission.grade ?? null,
      errorReason:
        submission.status === GradingStatusEnum.ERROR
          ? (submission.gradingError ?? null)
          : null,
      isOnHold: submission.isOnHold,
      submittedAt,
      queuedAt,
      startedAt,
      finishedAt,
      serverTime: now,
      sinceSubmissionMs: msBetween(submittedAt, now),
      queueWaitMs: queuedAt
        ? msBetween(queuedAt, startedAt ?? finishedAt ?? now)
        : null,
      queuePosition,
      gradingDurationMs: startedAt
        ? msBetween(startedAt, finishedAt ?? now)
        : null,
    };
  }

  /**
   * Submissions the user may open: any in a course they teach or TA, and otherwise only
   * their own, on published assignments that have opened.
   */
  private visibleSubmissionsQuery(user: JwtPayload) {
    const qb = this.submissionsQuery();

    if (hasRole(user, Role.TEACHER)) {
      return qb.where({ 'c.teacher': user.id });
    }
    return qb.join('c.memberships', 'cm', { user: user.id }).where({
      $or: [
        { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
        { ...onAlias('a', openToStudents()), 'sol.user': user.id },
      ],
    });
  }

  private submissionsQuery() {
    return this.em
      .createQueryBuilder(Submission, 's')
      .join('s.solution', 'sol')
      .join('sol.step', 'st')
      .join('st.assignment', 'a')
      .join('a.course', 'c');
  }

  async findOne(id: number, user: JwtPayload): Promise<Submission> {
    const submission = await this.visibleSubmissionsQuery(user)
      .andWhere({ 's.id': id })
      .getSingleResult();

    if (!submission) {
      throw new NotFoundException(`Submission with id ${id} not found`);
    }
    return await this.em.populate(submission, ['solution', 'gradedBy']);
  }

  /**
   * The file a student handed in on a code upload or file step, for the student who sent
   * it and the course's staff.
   */
  async submissionFile(id: number, user: JwtPayload): Promise<StoredUpload> {
    return this.storedUpload(await this.findOne(id, user));
  }

  private async storedUpload(submission: Submission): Promise<StoredUpload> {
    await this.em.populate(submission, ['solution.step.submissionType']);
    const type = submission.solution.step.submissionType.type;
    if (!isFileSubmissionType(type) || !submission.content) {
      throw new NotFoundException('This submission has no uploaded file');
    }
    // Stored names are server-generated; basename keeps a bad value from escaping the folder
    const filePath = path.join(
      getSubmissionsDir(),
      path.basename(submission.content),
    );
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('The uploaded file is no longer stored');
    }
    return {
      filePath,
      fileName: originalSubmissionFileName(submission.content),
      mimeType:
        type === SubmissionTypeEnum.File
          ? submissionFileMimeType(submission.content)
          : 'application/zip',
    };
  }

  /**
   * The zip handed in with a submission, for looking inside it: for whoever may download it,
   * which on the grading runs pages includes platform admins.
   */
  private async submissionZip(id: number, user: JwtPayload): Promise<string> {
    const submission = await this.statusVisibleSubmissionsQuery(user)
      .andWhere({ 's.id': id })
      .getSingleResult();
    if (!submission) {
      throw new NotFoundException(`Submission with id ${id} not found`);
    }
    const { filePath, mimeType } = await this.storedUpload(submission);
    if (mimeType !== 'application/zip') {
      throw new BadRequestException('This submission is not a zip file.');
    }
    return filePath;
  }

  /** The files inside a submitted zip. */
  async zipTree(id: number, user: JwtPayload): Promise<ZipTree> {
    return readZipTree(await this.submissionZip(id, user));
  }

  /** One file from inside a submitted zip. */
  async zipFile(
    id: number,
    filePath: string,
    user: JwtPayload,
  ): Promise<ZipFileContent> {
    const file = await readZipFile(
      await this.submissionZip(id, user),
      filePath,
    );
    if (!file) {
      throw new NotFoundException('File not found in the zip archive.');
    }
    return file;
  }

  async update(
    id: number,
    updateSubmissionDto: UpdateSubmissionDto,
    user: JwtPayload,
  ) {
    const submission = await this.findOne(id, user);
    await this.em.populate(submission, ['solution.step.assignment.course']);
    assertCourseNotArchived(submission.solution?.step?.assignment?.course);
    const { grade, feedback_html } = updateSubmissionDto;
    await this.em.populate(submission, ['solution.step']);
    const maxPoints = submission.solution.step.points;
    if (grade > maxPoints) {
      throw new BadRequestException(`Grade can't be more than ${maxPoints}.`);
    }
    const grader = await this.em.findOne(User, { id: user.id });
    await this.saveHandGrade(submission, {
      grade,
      // Grading without feedback keeps whatever feedback is already there
      ...(feedback_html !== undefined && {
        feedback_html: sanitizeFeedbackHtml(feedback_html),
      }),
      gradedBy: grader,
    });

    // After manual grading, evaluate step completion
    await this.stepCompletionService.evaluateStepCompletion(
      submission.solution,
    );
    await this.notificationsService.notifyGradePosted(submission.id);
    // Another attempt may count now, and that is the one compared
    this.similarityQueue.queueScan(submission.solution.step.id);

    return await this.em.populate(submission, ['solution', 'gradedBy']);
  }

  async remove(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    await this.em.populate(submission, ['solution.step.assignment.course']);
    assertCourseNotArchived(submission.solution?.step?.assignment?.course);
    // Its runs go with it (database cascade), so their activity logs should too
    const activityLogs = await activityLogsOfSubmission(this.em, submission.id);
    try {
      this.em.remove(submission);
      await this.em.flush();
      await removeActivityLogs(activityLogs);
      this.similarityQueue.queueScan(submission.solution.step.id);
      return submission;
    } catch {
      throw new ConflictException(
        `Submission with id ${id} cannot be removed due to existing references`,
      );
    }
  }

  /**
   * Approve or un-approve a submission for MANUAL_CHECKOFF steps.
   * Does not require setting a grade — just marks the step as complete or incomplete.
   */
  async checkoff(
    submissionId: number,
    checkoffDto: CheckoffStepDto,
    user: JwtPayload,
  ): Promise<Submission> {
    const submission = await this.findOne(submissionId, user);
    const solution = submission.solution;

    // Check the step's grading type or completion criterion
    const populatedSolution = await this.em.populate(solution, [
      'step.gradingType',
      'step.assignment.course',
    ]);
    const stepEntity = populatedSolution.step;
    assertCourseNotArchived(stepEntity.assignment?.course);

    const isCheckoffStep =
      stepEntity.completionCriterion ===
        StepCompletionCriterionEnum.MANUAL_CHECKOFF ||
      stepEntity.gradingType?.type === GradingTypeEnum.CHECKOFF;

    if (!isCheckoffStep) {
      throw new ConflictException(
        `This submission is not for a step with check-off grading type or MANUAL_CHECKOFF completion criterion`,
      );
    }

    // Approve: set grade to full points and add feedback
    if (checkoffDto.approve) {
      const grader = await this.em.findOne(User, { id: user.id });
      await this.saveHandGrade(submission, {
        grade: stepEntity.points,
        feedback_html: sanitizeFeedbackHtml(checkoffDto.feedback_html ?? ''),
        gradedBy: grader,
      });
    } else {
      // Un-approve: remove the grade so the step goes back to incomplete
      wrap(submission).assign({
        grade: null,
        feedback_html: '',
        status: GradingStatusEnum.AWAITING_REVIEW,
        gradedBy: null,
        gradingError: null,
        gradingFinishedAt: null,
      });
    }

    await this.em.flush();
    await this.stepCompletionService.evaluateStepCompletion(
      submission.solution,
    );
    this.similarityQueue.queueScan(stepEntity.id);
    if (checkoffDto.approve) {
      await this.notificationsService.notifyGradePosted(submission.id);
    }

    return await this.em.populate(submission, ['solution', 'gradedBy']);
  }
}
