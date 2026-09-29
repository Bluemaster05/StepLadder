import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, QueryOrder, wrap } from '@mikro-orm/postgresql';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import { Step } from './entities/step.entity';
import { User } from '../users/entities/user.entity';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { SubmissionTypeService } from '../submission-type/submission-type.service';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { StepsGradingStorageService } from './steps-grading-storage.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import {
  StepProgressInfoDto,
  StepProgressEntryDto,
  StepAttemptDto,
} from './dto/step-progression-response.dto';
import { StepProgressionModeEnum } from './enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from './enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from './enums/stepContentType.enum';
@Injectable()
export class StepsService {
  constructor(
    private readonly em: EntityManager,
    private readonly gradingTypesService: GradingTypeService,
    private readonly submissionTypesService: SubmissionTypeService,
    private readonly assignmentsService: AssignmentsService,
    private readonly stepsGradingStorageService: StepsGradingStorageService,
  ) {}

  async create(
    createStepDto: CreateStepDto,
    user: JwtPayload,
    file?: Express.Multer.File,
  ) {
    const gradingType = await this.gradingTypesService.findOne(
      createStepDto.grading_type_id,
    );
    const submissionType = await this.submissionTypesService.findOne(
      createStepDto.submission_type_id,
    );
    const assignment = await this.assignmentsService.findOne(
      createStepDto.assignment_id,
      user,
    );

    if (gradingType.type === GradingTypeEnum.AUTOGRADE && !file) {
      throw new ConflictException(
        `Autograde steps require an autograde file to be uploaded`,
      );
    }

    if (gradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
      throw new ConflictException(
        `Only autograde steps can have an autograde file uploaded`,
      );
    }

    let order = createStepDto.order;
    if (order === undefined || order === null) {
      const existingSteps = await this.em.find(
        Step,
        { assignment: { id: assignment.id } },
        { orderBy: { order: 'DESC' }, limit: 1 },
      );
      order = existingSteps.length > 0 ? existingSteps[0].order + 1 : 1;
    }

    const step = this.em.create(Step, {
      step_html: createStepDto.step_html,
      points: createStepDto.points,
      gradingType,
      submissionType,
      assignment,
      order,
      max_attempts: createStepDto.max_attempts ?? null,
      min_score: createStepDto.min_score ?? null,
      completionCriterion:
        createStepDto.completion_criterion ??
        StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      unlockedAttempts: createStepDto.unlocked_attempts ?? null,
      contentType:
        createStepDto.content_type ?? StepContentTypeEnum.RICH_TEXT,
    });
    this.em.persist(step);
    await this.em.flush();

    if (file) {
      const fileName = await this.stepsGradingStorageService.saveFile(
        file,
        step.id,
      );
      wrap(step).assign({
        gradingFileName: fileName,
      });
      await this.em.flush();
    }

    return await this.findOne(step.id, user);
  }

  async findAll(user: JwtPayload, assignmentId: number) {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );

    const isTa =
      (await this.em.count(CourseMembership, {
        course: assignment.course,
        user: user.id,
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      })) > 0;

    if (
      user.role === Role.TEACHER ||
      user.role === Role.PLATFORM_ADMIN ||
      isTa
    ) {
      return await this.em.find(
        Step,
        { assignment: { id: assignmentId } },
        {
          orderBy: { order: 'ASC' },
          populate: ['gradingType', 'submissionType'],
        },
      );
    }

    // Return all steps accessible to the user (enrolled students for published assignments)
    const qb = this.em
      .createQueryBuilder(Step, 's')
      .join('s.assignment', 'a')
      .join('a.course', 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({ 'a.id': assignmentId })
      .andWhere({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          { 'a.visableToStudents': true },
        ],
      })
      .orderBy({ order: QueryOrder.ASC });

    return await this.em.populate(await qb.getResult(), [
      'gradingType',
      'submissionType',
    ]);
  }

  async findOne(id: number, user: JwtPayload) {
    let step: Step | null = null;
    if (user.role === Role.TEACHER) {
      const qb = this.em
        .createQueryBuilder(Step, 's')
        .join('s.assignment', 'a')
        .join('a.course', 'c')
        .where({ 's.id': id, 'c.teacher': user.id });
      step = await qb.getSingleResult();
    } else {
      const qb = this.em
        .createQueryBuilder(Step, 's')
        .join('s.assignment', 'a')
        .join('a.course', 'c')
        .join('c.memberships', 'cm', { user: user.id })
        .where({ 's.id': id })
        .andWhere({
          $or: [
            { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
            { 'a.visableToStudents': true },
          ],
        });
      step = await qb.getSingleResult();
    }

    if (!step) {
      throw new NotFoundException(`Step with id ${id} not found`);
    }
    return await this.em.populate(step, ['gradingType', 'submissionType']);
  }

  async update(
    id: number,
    updateStepDto: UpdateStepDto,
    user: JwtPayload,
    file?: Express.Multer.File,
  ) {
    const step = await this.findOne(id, user);

    if (updateStepDto.grading_type_id) {
      const gradingType = await this.gradingTypesService.findOne(
        updateStepDto.grading_type_id,
      );
      if (
        gradingType.type === GradingTypeEnum.AUTOGRADE &&
        !file &&
        !step.gradingFileName
      ) {
        throw new ConflictException(
          `Autograde steps require an autograde file`,
        );
      }
      if (gradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
        throw new ConflictException(
          `Only autograde steps can have an autograde file`,
        );
      }
    }

    if (updateStepDto.grading_type_id) {
      const gradingType = await this.gradingTypesService.findOne(
        updateStepDto.grading_type_id,
      );
      wrap(step).assign({ gradingType });
    }
    if (updateStepDto.submission_type_id) {
      const submissionType = await this.submissionTypesService.findOne(
        updateStepDto.submission_type_id,
      );
      wrap(step).assign({ submissionType });
    }
    if (updateStepDto.assignment_id) {
      const assignment = await this.assignmentsService.findOne(
        updateStepDto.assignment_id,
        user,
      );
      wrap(step).assign({ assignment });
    }

    const {
      grading_type_id: _grading_type_id,
      submission_type_id: _submission_type_id,
      assignment_id: _assignment_id,
      completion_criterion,
      unlocked_attempts,
      content_type,
      title: _title,
      file: _file,
      ...scalarFields
    } = updateStepDto;
    wrap(step).assign({
      ...scalarFields,
      ...(completion_criterion !== undefined && {
        completionCriterion: completion_criterion,
      }),
      ...(unlocked_attempts !== undefined && {
        unlockedAttempts: unlocked_attempts,
      }),
      ...(content_type !== undefined && {
        contentType: content_type,
      }),
    });

    if (file) {
      const fileName = await this.stepsGradingStorageService.saveFile(
        file,
        step.id,
      );
      wrap(step).assign({ gradingFileName: fileName });
    }

    await this.em.flush();
    return await this.findOne(step.id, user);
  }

  /**
   * Get the active step for a student in a SEQUENTIAL assignment.
   * Returns the first incomplete step, or null if all steps are complete.
   */
  async getActiveStepForUser(
    user: JwtPayload,
    assignmentId: number,
    _assignment?: Assignment,
  ): Promise<Step | null> {
    // Only consider steps belonging to the given assignment
    const steps = await this.em.find(
      Step,
      { assignment: { id: assignmentId } },
      { orderBy: { order: 'ASC' } },
    );
    if (steps.length === 0) return null;

    const stepIds = steps.map((s) => s.id);
    const solutions = await this.em.find(
      Solution,
      {
        step: { $in: stepIds },
        user: { id: user.id },
      },
      { populate: ['step'] },
    );

    const solutionMap = new Map(solutions.map((sol) => [sol.step.id, sol]));

    for (const step of steps) {
      // Check if this step is complete for the user
      const solution = solutionMap.get(step.id);
      const isComplete = solution?.isComplete ?? false;
      if (!isComplete) {
        return step;
      }
    }

    return null; // All steps complete
  }

  /**
   * Get step progression info for a student in a SEQUENTIAL assignment.
   */
  async getStepProgress(
    user: JwtPayload,
    assignmentId: number,
  ): Promise<StepProgressInfoDto> {
    // Get the assignment
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );
    if (!assignment) {
      throw new NotFoundException(
        `Assignment with id ${assignmentId} not found`,
      );
    }

    // Get all steps for this assignment
    const steps = await this.em.find(
      Step,
      { assignment: { id: assignmentId } },
      { orderBy: { order: 'ASC' } },
    );

    const stepIds = steps.map((s) => s.id);
    const solutions = await this.em.find(
      Solution,
      {
        step: { $in: stepIds },
        user: { id: user.id },
      },
      { populate: ['step', 'submissions'] },
    );
    const solutionMap = new Map(solutions.map((sol) => [sol.step.id, sol]));

    const progressEntries: StepProgressEntryDto[] = [];
    let currentStepIndex = -1;
    let allComplete = true;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const solution = solutionMap.get(step.id);

      const rawSubmissions = solution ? [...solution.submissions] : [];
      rawSubmissions.sort(
        (a, b) =>
          (a.createdAt ? new Date(a.createdAt).getTime() : 0) -
          (b.createdAt ? new Date(b.createdAt).getTime() : 0),
      );

      const attempts: StepAttemptDto[] = rawSubmissions.map((sub, subIdx) => {
        const isGraded = sub.grade !== null && sub.grade !== undefined;
        return {
          id: sub.id,
          attemptNumber: subIdx + 1,
          status: isGraded ? 'GRADED' : 'SUBMITTED_FOR_REVIEW',
          submittedAt: sub.createdAt
            ? new Date(sub.createdAt).toISOString()
            : new Date().toISOString(),
          grade: sub.grade ?? null,
          content: sub.content ?? null,
          feedbackHtml: sub.feedback_html ?? null,
        };
      });

      const attemptsMade = solution?.attempts ?? attempts.length;

      let isComplete = solution?.isComplete ?? false;

      // If min_score is configured, step is complete ONLY if min_score is met or max_attempts reached
      if (step.min_score != null && step.min_score > 0) {
        const reachedMaxAttempts =
          step.max_attempts != null && attemptsMade >= step.max_attempts;
        const gradedAttempts = attempts.filter(
          (a) => a.grade !== null && a.grade !== undefined,
        );
        const highestGrade =
          gradedAttempts.length > 0
            ? Math.max(...gradedAttempts.map((a) => a.grade!))
            : null;
        const meetsMinScore =
          highestGrade !== null && highestGrade >= step.min_score;

        if (!meetsMinScore && !reachedMaxAttempts) {
          isComplete = false;
          if (solution && solution.isComplete) {
            solution.isComplete = false;
            await this.em.flush();
          }
        }
      }

      // A step is unlocked if:
      // - Assignment is FREE mode, or
      // - It's the first step, or
      // - All previous steps are complete
      const isUnlocked =
        assignment.stepProgressionMode === StepProgressionModeEnum.FREE ||
        i === 0 ||
        (i > 0 && (progressEntries[i - 1]?.isComplete ?? false));

      if (!isComplete) {
        allComplete = false;
      }

      if (!isComplete && isUnlocked && currentStepIndex === -1) {
        currentStepIndex = i;
      }

      let submissionStatus: 'IN_PROGRESS' | 'SUBMITTED_FOR_REVIEW' | 'GRADED' =
        'IN_PROGRESS';
      let latestGrade: number | null = null;

      if (attempts.length > 0) {
        const latestAttempt = attempts[attempts.length - 1];
        if (latestAttempt.status === 'SUBMITTED_FOR_REVIEW') {
          submissionStatus = 'SUBMITTED_FOR_REVIEW';
        } else {
          submissionStatus = 'GRADED';
          latestGrade = latestAttempt.grade ?? null;
        }
      } else if (isComplete) {
        submissionStatus = 'GRADED';
        latestGrade = step.points ?? 0;
      }

      progressEntries.push({
        stepId: step.id,
        order: step.order,
        isComplete,
        isUnlocked,
        attemptsMade,
        submissionStatus,
        grade: latestGrade,
        attempts,
      });
    }

    // If no incomplete unlocked step found and not all complete, set current to first incomplete
    if (currentStepIndex === -1 && !allComplete) {
      for (let i = 0; i < progressEntries.length; i++) {
        if (!progressEntries[i].isComplete) {
          currentStepIndex = i;
          break;
        }
      }
    }

    // Handle case where all steps are complete
    if (allComplete) {
      currentStepIndex = steps.length - 1;
    }

    const nextStepId =
      currentStepIndex >= 0 && currentStepIndex < steps.length - 1
        ? (steps[currentStepIndex + 1]?.id ?? null)
        : null;

    const completedCount = progressEntries.filter((e) => e.isComplete).length;
    const progressPercent =
      steps.length > 0 ? Math.round((completedCount / steps.length) * 100) : 0;

    return {
      totalSteps: steps.length,
      currentStepIndex: currentStepIndex >= 0 ? currentStepIndex : 0,
      isComplete: allComplete,
      progressPercent,
      nextStepId,
      steps: progressEntries,
    };
  }

  async isStepUnlocked(
    user: JwtPayload,
    step: Step,
    assignment: Assignment,
  ): Promise<boolean> {
    if (assignment.stepProgressionMode === StepProgressionModeEnum.FREE) {
      return true;
    }

    const steps = await this.em.find(
      Step,
      { assignment: { id: assignment.id } },
      { orderBy: { order: 'ASC' } },
    );

    const currentIndex = steps.findIndex((s) => s.id === step.id);
    if (currentIndex <= 0) {
      return true;
    }

    const previousSteps = steps.slice(0, currentIndex);
    const prevStepIds = previousSteps.map((s) => s.id);
    const prevSolutions = await this.em.find(Solution, {
      step: { $in: prevStepIds },
      user: { id: user.id },
    });

    const solutionMap = new Map(prevSolutions.map((s) => [s.step.id, s]));

    for (const prev of previousSteps) {
      const sol = solutionMap.get(prev.id);
      if (!sol || !sol.isComplete) {
        return false;
      }
      if (prev.min_score != null && prev.min_score > 0) {
        const reachedMax =
          prev.max_attempts != null && sol.attempts >= prev.max_attempts;
        const passingSubmissionsCount = await this.em.count(Submission, {
          solution: { id: sol.id },
          grade: { $gte: prev.min_score },
        });
        if (passingSubmissionsCount === 0 && !reachedMax) {
          return false;
        }
      }
    }

    return true;
  }

  async completeStep(stepId: number, user: JwtPayload) {
    const step = await this.findOne(stepId, user);
    if (!step) {
      throw new NotFoundException(`Step with id ${stepId} not found`);
    }

    await this.em.populate(step, [
      'assignment.course',
      'gradingType',
      'submissionType',
    ]);

    const isNoSubmission =
      step.submissionType?.type === SubmissionTypeEnum.None ||
      step.submissionType?.type?.toLowerCase() === 'none' ||
      step.gradingType?.type === GradingTypeEnum.NONE;

    let solution = await this.em.findOne(Solution, {
      step: { id: step.id },
      user: { id: user.id },
    });

    const hasGradedSubmission =
      solution &&
      (await this.em.count(Submission, {
        solution: { id: solution.id },
        grade: { $ne: null },
      })) > 0;

    const attemptsMade = solution?.attempts ?? 0;
    const reachedMaxAttempts =
      step.max_attempts != null && attemptsMade >= step.max_attempts;

    let meetsPassingScore = true;
    if (step.min_score != null && step.min_score > 0) {
      const highestOrLatestGraded = solution
        ? await this.em.findOne(
            Submission,
            { solution: { id: solution.id }, grade: { $gte: step.min_score } },
          )
        : null;
      meetsPassingScore = highestOrLatestGraded !== null;
    }

    if (!isNoSubmission) {
      if (!hasGradedSubmission) {
        throw new ConflictException(
          `Step ${stepId} requires a submission and cannot be marked complete directly`,
        );
      }
      if (!meetsPassingScore && !reachedMaxAttempts) {
        throw new ConflictException(
          `Step ${stepId} requires a minimum score of ${step.min_score} or reaching maximum attempts to continue`,
        );
      }
    }

    // Verify course membership
    const isStudent =
      (await this.em.count(CourseMembership, {
        course: step.assignment.course,
        user: user.id,
        role: CourseMembershipRole.STUDENT,
      })) > 0;

    if (!isStudent && user.role !== Role.PLATFORM_ADMIN) {
      throw new ForbiddenException(
        `Only enrolled students can complete steps`,
      );
    }

    // If sequential, verify step is unlocked
    if (
      step.assignment.stepProgressionMode === StepProgressionModeEnum.SEQUENTIAL
    ) {
      const isUnlocked = await this.isStepUnlocked(user, step, step.assignment);
      if (!isUnlocked) {
        throw new ConflictException(
          `You must complete previous steps before completing this step`,
        );
      }
    }

    if (!solution) {
      const userEntity = await this.em.findOneOrFail(User, { id: user.id });
      solution = this.em.create(Solution, {
        step,
        user: userEntity,
        attempts: 1,
        isComplete: true,
      });
      this.em.persist(solution);
    } else {
      solution.isComplete = true;
      if (solution.attempts === 0) {
        solution.attempts = 1;
      }
    }

    const fullPoints = step.points ?? 0;
    const existingSubmission = solution.id
      ? await this.em.findOne(
          Submission,
          { solution: { id: solution.id } },
          { orderBy: { createdAt: QueryOrder.DESC } },
        )
      : null;

    if (existingSubmission) {
      if (existingSubmission.grade === null || existingSubmission.grade === undefined) {
        existingSubmission.grade = fullPoints;
      }
    } else {
      const submission = this.em.create(Submission, {
        solution,
        content: 'Completed',
        grade: fullPoints,
        feedback_html: '<p>Completed</p>',
      });
      this.em.persist(submission);
    }

    await this.em.flush();

    return {
      success: true,
      isComplete: true,
    };
  }

  async remove(id: number, user: JwtPayload) {
    const step = await this.findOne(id, user);
    try {
      this.em.remove(step);
      await this.em.flush();
      return step;
    } catch {
      throw new ConflictException(
        `Step with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
