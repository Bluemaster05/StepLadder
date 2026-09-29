import {
  ConflictException,
  Injectable,
  NotFoundException,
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
      if (!solution && step.max_attempts <= 0) {
        throw new ConflictException(
          `Solution for step id ${step.id} and user id ${user.id} has reached the maximum number of attempts`,
        );
      }

      if (solution && solution.attempts >= step.max_attempts) {
        throw new ConflictException(
          `Solution for step id ${step.id} and user id ${user.id} has reached the maximum number of attempts`,
        );
      }
    }

    if (solution && userPayload.role !== Role.PLATFORM_ADMIN) {
      const pendingSubmission = await this.em.findOne(Submission, {
        solution: solution.id,
        grade: null,
      });

      if (pendingSubmission) {
        throw new ConflictException(
          `A submission for step id ${step.id} is still awaiting grading`,
        );
      }
    }

    if (step.gradingType.type === GradingTypeEnum.NONE) {
      throw new ConflictException(
        `Submissions cannot be created for steps with grading type NONE`,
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

    const submission = this.em.create(Submission, {
      content,
      solution,
      grade: null,
      feedback_html: '',
    });
    this.em.persist([solution, submission]);
    await this.em.flush();

    if (step.gradingType.type === GradingTypeEnum.AUTOGRADE) {
      if (!step.gradingFileName) {
        throw new ConflictException(
          `No grading file configured for step id ${step.id}`,
        );
      }

      await this.gradingQueueService.queue.add('grading', {
        type: step.submissionType.type,
        content,
        instructorCodeName: step.gradingFileName,
        submissionId: submission.id,
      });
    }

    return await this.findOne(submission.id, userPayload);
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
    wrap(submission).assign(updateSubmissionDto);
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
      });
    } else {
      // Un-approve: remove the grade so the step goes back to incomplete
      wrap(submission).assign({
        grade: null,
        feedback_html: '',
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
      stepEntity.max_attempts != null && attemptsCount >= stepEntity.max_attempts;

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
      isComplete = meetsMinScore || (reachedMaxAttempts && gradedSubmissions.length > 0);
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
