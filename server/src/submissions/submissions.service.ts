import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { CheckoffStepDto } from './dto/checkoff-step.dto';
import { Submission } from './entities/submission.entity';
import { UsersService } from '../users/users.service';
import { StepsService } from '../steps/steps.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { CoursesService } from '../courses/courses.service';
import { hasRole, isAdminOnly, Role } from '../users/enums/role.enum';
import { stackOf } from '../logging/stackOf';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepCompletionService } from './step-completion.service';
import { createQueuedRun } from '../grading-runs/createQueuedRun';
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
import { Assignment } from '../assignments/entities/assignment.entity';
import { Solution } from './entities/solution.entity';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import {
  activityLogsOfSubmission,
  removeActivityLogs,
} from './activityLogFiles';
import { BYTES_PER_MB } from '../common/uploads/zip-upload.interceptor';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';

export const MAX_STATUS_IDS_PER_REQUEST = 100;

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
    let solution = await this.solutionService.findByStepIdAndUserId(
      step.id,
      user.id,
    );

    // Validate sequential progression if applicable
    const assignment = await this.assignmentsService.findOne(
      step.assignment.id,
      userPayload,
    );
    if (
      assignment &&
      assignment.stepProgressionMode === StepProgressionModeEnum.SEQUENTIAL &&
      !isAdminOnly(userPayload)
    ) {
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

    if (!isAdminOnly(userPayload) && step.max_attempts != null) {
      const usedAttempts = solution?.attempts ?? 0;
      if (usedAttempts >= step.max_attempts) {
        // Shown to the student as-is
        const maxAttempts = Number(step.max_attempts);
        throw new ConflictException(
          maxAttempts <= 0
            ? 'This step does not accept submissions.'
            : `You've used all ${maxAttempts} ${maxAttempts === 1 ? 'attempt' : 'attempts'} for this step.`,
        );
      }
    }

    if (solution && !isAdminOnly(userPayload)) {
      const pendingSubmission = await this.em.findOne(Submission, {
        solution: solution.id,
        status: { $in: IN_PROGRESS_GRADING_STATUSES },
      });

      if (pendingSubmission) {
        throw new ConflictException(
          'Your last submission for this step has not been graded yet. Wait for it to finish before submitting again.',
        );
      }
    }

    if (step.gradingType.type === GradingTypeEnum.NONE) {
      throw new ConflictException(
        `Submissions cannot be created for steps with grading type NONE`,
      );
    }

    if (file) {
      // The upload was already cut off at the platform maximum; this is the step's own cap
      const platform = await getPlatformSettings(this.em);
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
        `No grading file configured for step id ${step.id}`,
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
      );
    }
    solution.attempts = (solution.attempts ?? 0) + 1;

    const isAutograde = step.gradingType.type === GradingTypeEnum.AUTOGRADE;
    const submission = this.em.create(Submission, {
      content,
      solution,
      grade: null,
      feedback_html: '',
      status: isAutograde
        ? GradingStatusEnum.QUEUED
        : GradingStatusEnum.AWAITING_REVIEW,
      gradingQueuedAt: isAutograde ? new Date() : null,
    });
    this.em.persist([solution, submission]);
    await this.em.flush();

    if (isAutograde) {
      const run = await createQueuedRun(
        this.em,
        submission,
        GradingRunTriggerEnum.SUBMISSION,
        { graderFileName: step.gradingFileName },
      );
      await this.em.flush();
      try {
        await this.enqueueGrading(submission, step, run);
      } catch (err) {
        // Roll back so the student isn't left with an ungraded submission
        // that blocks every future attempt.
        this.logger.error('Failed to queue grading job', stackOf(err));
        solution.attempts -= 1;
        this.em.remove(run);
        this.em.remove(submission);
        await this.em.flush();
        throw new ServiceUnavailableException(
          'Grading is currently unavailable. Please try again later.',
        );
      }
    }

    return await this.findOne(submission.id, userPayload);
  }

  private async enqueueGrading(
    submission: Submission,
    step: Step,
    run: GradingRun,
  ) {
    if (!step.gradingFileName) {
      throw new ConflictException(
        `No grading file configured for step id ${step.id}`,
      );
    }
    const job = await this.gradingQueueService.queue.add('grading', {
      type: step.submissionType.type,
      content: submission.content ?? '',
      instructorCodeName: step.gradingFileName,
      submissionId: submission.id,
      runId: run.id,
      requestId: run.requestId ?? undefined,
    });
    run.jobId = job.id ?? null;
    await this.em.flush();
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
    ]);
    const step = submission.solution.step;

    if (step.gradingType.type !== GradingTypeEnum.AUTOGRADE) {
      throw new ConflictException(
        `Only submissions for autograded steps can be re-run`,
      );
    }
    if (!FINAL_GRADING_STATUSES.includes(submission.status)) {
      throw new ConflictException(
        `Only graded or failed submissions can be re-run (current status: ${submission.status})`,
      );
    }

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
      throw new ConflictException(
        'This submission was just queued for grading again by someone else',
      );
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
      throw new ServiceUnavailableException(
        'Grading is currently unavailable. Please try again later.',
      );
    }
    return run;
  }

  /**
   * Submissions the user may see the grading status of: their own, any in a
   * course they teach, or any in a course they TA.
   */
  private statusVisibleSubmissionsQuery(user: JwtPayload) {
    const qb = this.em
      .createQueryBuilder(Submission, 's')
      .join('s.solution', 'sol')
      .join('sol.step', 'st')
      .join('st.assignment', 'a')
      .join('a.course', 'c');

    if (hasRole(user, Role.PLATFORM_ADMIN)) {
      return qb;
    }
    if (hasRole(user, Role.TEACHER)) {
      return qb.where({ 'c.teacher': user.id });
    }
    return qb
      .leftJoin('c.memberships', 'cm', {
        user: user.id,
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      })
      .where({
        $or: [{ 'sol.user': user.id }, { 'cm.id': { $ne: null } }],
      });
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
    return this.toGradingStatus(submission, new Date());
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
    const now = new Date();
    return submissions.map((s) => this.toGradingStatus(s, now));
  }

  private toGradingStatus(
    submission: Submission,
    now: Date,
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
      submittedAt,
      queuedAt,
      startedAt,
      finishedAt,
      serverTime: now,
      sinceSubmissionMs: msBetween(submittedAt, now),
      queueWaitMs: queuedAt
        ? msBetween(queuedAt, startedAt ?? finishedAt ?? now)
        : null,
      gradingDurationMs: startedAt
        ? msBetween(startedAt, finishedAt ?? now)
        : null,
    };
  }

  /**
   * Submissions the user may open: any in a course they teach or TA, and otherwise only
   * their own, on assignments that are published.
   */
  private visibleSubmissionsQuery(user: JwtPayload) {
    const qb = this.em
      .createQueryBuilder(Submission, 's')
      .join('s.solution', 'sol')
      .join('sol.step', 'st')
      .join('st.assignment', 'a')
      .join('a.course', 'c');

    if (hasRole(user, Role.TEACHER)) {
      return qb.where({ 'c.teacher': user.id });
    }
    return qb.join('c.memberships', 'cm', { user: user.id }).where({
      $or: [
        { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
        { 'a.visableToStudents': true, 'sol.user': user.id },
      ],
    });
  }

  async findAll(user: JwtPayload): Promise<Submission[]> {
    const submissions = await this.visibleSubmissionsQuery(user).getResult();
    return await this.em.populate(submissions, ['solution', 'gradedBy']);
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

  async update(
    id: number,
    updateSubmissionDto: UpdateSubmissionDto,
    user: JwtPayload,
  ) {
    const submission = await this.findOne(id, user);
    if (
      submission.status === GradingStatusEnum.QUEUED ||
      submission.status === GradingStatusEnum.RUNNING
    ) {
      throw new ConflictException(
        `Submission with id ${id} is currently being autograded`,
      );
    }
    const { grade, feedback_html } = updateSubmissionDto;
    const grader = await this.em.findOne(User, { id: user.id });
    wrap(submission).assign({
      grade,
      // Grading without feedback keeps whatever feedback is already there
      ...(feedback_html !== undefined && {
        feedback_html: sanitizeFeedbackHtml(feedback_html),
      }),
      status: GradingStatusEnum.GRADED,
      gradedBy: grader ?? null,
      gradingError: null,
      gradingFinishedAt: new Date(),
    });
    await this.em.flush();

    // After manual grading, evaluate step completion
    await this.stepCompletionService.evaluateStepCompletion(
      submission.solution,
    );

    return await this.em.populate(submission, ['solution', 'gradedBy']);
  }

  async remove(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    // Its runs go with it (database cascade), so their activity logs should too
    const activityLogs = await activityLogsOfSubmission(this.em, submission.id);
    try {
      this.em.remove(submission);
      await this.em.flush();
      await removeActivityLogs(activityLogs);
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
    ]);
    const stepEntity = populatedSolution.step;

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
      wrap(submission).assign({
        grade: stepEntity.points,
        feedback_html: sanitizeFeedbackHtml(checkoffDto.feedback_html ?? ''),
        status: GradingStatusEnum.GRADED,
        gradedBy: grader ?? null,
        gradingError: null,
        gradingFinishedAt: new Date(),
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

    return await this.em.populate(submission, ['solution', 'gradedBy']);
  }

  /**
   * Check if a step is unlocked for a user in a SEQUENTIAL assignment.
   * A step is unlocked if:
   * - Assignment is FREE mode, or
   * - It's the first step (order === 1), or
   * - All previous steps are complete for this user
   */
  async isStepUnlocked(
    user: JwtPayload,
    step: Step,
    assignment: Assignment,
  ): Promise<boolean> {
    if (assignment.stepProgressionMode === StepProgressionModeEnum.FREE) {
      return true;
    }

    // First step is always unlocked
    if (step.order === 1) {
      return true;
    }

    // Get all steps with lower order from the same assignment
    const previousSteps = await this.em.find(Step, {
      assignment: { id: assignment.id },
      order: { $lt: step.order },
    });

    // All previous steps must be complete
    for (const prevStep of previousSteps) {
      const sol = await this.em.findOne(Solution, {
        step: { id: prevStep.id },
        user: { id: user.id },
      });
      if (!sol || !sol.isComplete) {
        return false;
      }
    }

    return true;
  }

  /**
   * Evaluate whether a step is complete based on its completion criterion.
   * Updates the Solution.isComplete field if the criterion is met.
   */
  async evaluateStepCompletion(solution: Solution): Promise<boolean> {
    const populatedSolution = await this.em.populate(solution, [
      'step',
      'submissions',
    ]);
    const stepEntity = populatedSolution.step;
    const criterion = stepEntity.completionCriterion;
    const unlockedAttempts = stepEntity.unlockedAttempts;

    if (!criterion) {
      return solution.isComplete;
    }

    const gradedSubmissions = [...populatedSolution.submissions].filter(
      (
        s,
      ): s is import('../submissions/entities/submission.entity').Submission & {
        grade: number;
      } => s.grade !== null && s.grade !== undefined,
    );

    const attemptsCount = solution.attempts;
    const reachedMaxAttempts =
      stepEntity.max_attempts != null &&
      attemptsCount >= stepEntity.max_attempts;

    const highestGrade =
      gradedSubmissions.length > 0
        ? Math.max(...gradedSubmissions.map((s) => s.grade))
        : null;

    const meetsMinScore =
      stepEntity.min_score != null && stepEntity.min_score > 0
        ? highestGrade !== null && highestGrade >= stepEntity.min_score
        : gradedSubmissions.length > 0;

    let isComplete = false;

    // If step has a min_score configured:
    // It is ONLY complete if student meets min_score OR reaches max_attempts (with a graded submission)
    if (stepEntity.min_score != null && stepEntity.min_score > 0) {
      isComplete =
        meetsMinScore || (reachedMaxAttempts && gradedSubmissions.length > 0);
    } else {
      switch (criterion) {
        case StepCompletionCriterionEnum.MANUAL_CHECKOFF:
          // Complete if at least one submission has been graded (any TA/teacher grade marks it complete)
          isComplete = gradedSubmissions.length > 0;
          break;

        case StepCompletionCriterionEnum.FULL_POINTS:
          // Complete if at least one submission has full points (includes auto-grade) or reached max attempts
          isComplete =
            gradedSubmissions.some((s) => s.grade === stepEntity.points) ||
            (reachedMaxAttempts && gradedSubmissions.length > 0);
          break;

        case StepCompletionCriterionEnum.ATTEMPT_THRESHOLD:
          // Complete if attempts reach the threshold
          if (unlockedAttempts !== null && unlockedAttempts !== undefined) {
            isComplete = solution.attempts >= unlockedAttempts;
          }
          break;
      }
    }

    if (isComplete !== solution.isComplete) {
      solution.isComplete = isComplete;
      await this.em.flush();
    }

    return isComplete;
  }
}
