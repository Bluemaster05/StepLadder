import {
  ConflictException,
  Injectable,
  NotFoundException,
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
import { Solution } from './entities/solution.entity';
import { CoursesService } from '../courses/courses.service';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { Step } from '../steps/entities/step.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import {
  FINAL_GRADING_STATUSES,
  GradingStatusEnum,
  IN_PROGRESS_GRADING_STATUSES,
} from './enums/gradingStatus.enum';
import { GradingStatusResponseDto } from './dto/grading-status-response.dto';

export const MAX_STATUS_IDS_PER_REQUEST = 100;

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly stepsService: StepsService,
    private readonly submissionStorageService: SubmissionStorageService,
    private readonly solutionService: SolutionService,
    private readonly CoursesService: CoursesService,
    private readonly gradingQueueService: GradingQueueService,
    private readonly assignmentsService: AssignmentsService,
  ) { }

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
      userPayload.role !== Role.PLATFORM_ADMIN
    ) {
      const isUnlocked = await this.isStepUnlocked(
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

    if (userPayload.role !== Role.PLATFORM_ADMIN && step.max_attempts != null) {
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

    if (solution && userPayload.role !== Role.PLATFORM_ADMIN) {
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
      try {
        await this.enqueueGrading(submission, step);
      } catch (err) {
        // Roll back so the student isn't left with an ungraded submission
        // that blocks every future attempt.
        console.error('Failed to queue grading job:', err);
        solution.attempts -= 1;
        this.em.remove(submission);
        await this.em.flush();
        throw new ServiceUnavailableException(
          'Grading is currently unavailable. Please try again later.',
        );
      }
    }

    return await this.findOne(submission.id, userPayload);
  }

  private async enqueueGrading(submission: Submission, step: Step) {
    if (!step.gradingFileName) {
      throw new ConflictException(
        `No grading file configured for step id ${step.id}`,
      );
    }
    await this.gradingQueueService.queue.add('grading', {
      type: step.submissionType.type,
      content: submission.content ?? '',
      instructorCodeName: step.gradingFileName,
      submissionId: submission.id,
    });
  }

  /**
   * Re-run the autograder for a submission whose grading failed.
   * The student's attempt count is not changed.
   */
  async regrade(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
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
    if (submission.status !== GradingStatusEnum.ERROR) {
      throw new ConflictException(
        `Only submissions whose grading failed can be re-run (current status: ${submission.status})`,
      );
    }

    const previous = {
      status: submission.status,
      gradingError: submission.gradingError,
      gradingQueuedAt: submission.gradingQueuedAt,
      gradingStartedAt: submission.gradingStartedAt,
      gradingFinishedAt: submission.gradingFinishedAt,
    };
    wrap(submission).assign({
      status: GradingStatusEnum.QUEUED,
      gradingError: null,
      gradingQueuedAt: new Date(),
      gradingStartedAt: null,
      gradingFinishedAt: null,
    });
    await this.em.flush();

    try {
      await this.enqueueGrading(submission, step);
    } catch (err) {
      console.error('Failed to queue re-grade job:', err);
      wrap(submission).assign(previous);
      await this.em.flush();
      if (err instanceof ConflictException) {
        throw err;
      }
      throw new ServiceUnavailableException(
        'Grading is currently unavailable. Please try again later.',
      );
    }

    return await this.findOne(submission.id, user);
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

    if (user.role === Role.PLATFORM_ADMIN) {
      return qb;
    }
    if (user.role === Role.TEACHER) {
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

  async findAll(
    user: JwtPayload,
    solutionId?: number,
  ): Promise<Submission[]> {
    if (user.role === Role.TEACHER) {
      const qb = this.em
        .createQueryBuilder(Submission, 's')
        .join('s.solution', 'sol')
        .join('sol.step', 'st')
        .join('st.assignment', 'a')
        .join('a.course', 'c')
        .where({ 'c.teacher': user.id });
      if (solutionId) {
        qb.andWhere({ 'sol.id': solutionId });
      }
      return await this.em.populate(await qb.getResult(), ['solution']);
    }
    const qb = this.em
      .createQueryBuilder(Submission, 's')
      .join('s.solution', 'sol')
      .join('sol.step', 'st')
      .join('st.assignment', 'a')
      .join('a.course', 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          { 'a.visableToStudents': true },
        ],
      });

    if (solutionId) {
      qb.andWhere({ 'sol.id': solutionId });
    }
    return await this.em.populate(await qb.getResult(), ['solution']);
  }

  async findOne(id: number, user: JwtPayload) {
    let submission: Submission | null = null;
    if (user.role === Role.TEACHER) {
      const qb = this.em
        .createQueryBuilder(Submission, 's')
        .join('s.solution', 'sol')
        .join('sol.step', 'st')
        .join('st.assignment', 'a')
        .join('a.course', 'c')
        .where({ 's.id': id, 'c.teacher': user.id });
      submission = await qb.getSingleResult();
    } else {
      const qb = this.em
        .createQueryBuilder(Submission, 's')
        .join('s.solution', 'sol')
        .join('sol.step', 'st')
        .join('st.assignment', 'a')
        .join('a.course', 'c')
        .join('c.memberships', 'cm', { user: user.id })
        .where({ 's.id': id })
        .andWhere({
          $or: [
            { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
            { 'a.visableToStudents': true },
          ],
        });
      submission = await qb.getSingleResult();
    }

    if (!submission) {
      throw new NotFoundException(`Submission with id ${id} not found`);
    }
    return await this.em.populate(submission, ['solution']);
  }

  async findByStepId(step_id: number, user_id: number) {
    const solution = await this.solutionService.findByStepIdAndUserId(
      step_id,
      user_id,
    );
    if (!solution) {
      throw new NotFoundException(
        `Solution for step id ${step_id} and user id ${user_id} not found`,
      );
    }
    return solution;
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
    wrap(submission).assign({
      ...updateSubmissionDto,
      status: GradingStatusEnum.GRADED,
      gradingError: null,
      gradingFinishedAt: new Date(),
    });
    await this.em.flush();

    // After manual grading, evaluate step completion
    await this.evaluateStepCompletion(submission.solution);

    return submission;
  }

  async remove(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    try {
      this.em.remove(submission);
      await this.em.flush();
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
      wrap(submission).assign({
        grade: stepEntity.points,
        feedback_html: checkoffDto.feedback_html ?? '',
        status: GradingStatusEnum.GRADED,
        gradingError: null,
        gradingFinishedAt: new Date(),
      });
    } else {
      // Un-approve: remove the grade so the step goes back to incomplete
      wrap(submission).assign({
        grade: null,
        feedback_html: '',
        status: GradingStatusEnum.AWAITING_REVIEW,
        gradingError: null,
        gradingFinishedAt: null,
      });
    }

    await this.em.flush();
    await this.evaluateStepCompletion(submission.solution);

    return await this.em.populate(submission, ['solution']);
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
  async evaluateStepCompletion(
    solution: Solution,
    em: EntityManager = this.em,
  ): Promise<boolean> {
    const populatedSolution = await em.populate(solution, [
      'step',
      'submissions',
    ]);
    const stepEntity = populatedSolution.step;
    const criterion = stepEntity.completionCriterion;
    const unlockedAttempts = stepEntity.unlockedAttempts;

    if (!criterion) {
      return solution.isComplete;
    }

    let isComplete = false;

    switch (criterion) {
      case StepCompletionCriterionEnum.MANUAL_CHECKOFF:
        // Complete if at least one submission has been graded (any TA/teacher grade marks it complete)
        const gradedSubmissions = [...populatedSolution.submissions].filter(
          (
            s,
          ): s is import('../submissions/entities/submission.entity').Submission & {
            grade: number;
          } => s.grade !== null && s.grade !== undefined,
        );
        isComplete = gradedSubmissions.length > 0;
        break;

      case StepCompletionCriterionEnum.FULL_POINTS:
        // Complete if at least one submission has full points (includes auto-grade)
        const allSubmissions = [...populatedSolution.submissions];
        isComplete = allSubmissions.some(
          (s) =>
            s.grade !== null &&
            s.grade !== undefined &&
            s.grade === stepEntity.points,
        );
        break;

      case StepCompletionCriterionEnum.ATTEMPT_THRESHOLD:
        // Complete if attempts reach the threshold
        if (unlockedAttempts !== null && unlockedAttempts !== undefined) {
          isComplete = solution.attempts >= unlockedAttempts;
        }
        break;
    }

    if (isComplete !== solution.isComplete) {
      solution.isComplete = isComplete;
      await em.flush();
    }

    return isComplete;
  }
}
