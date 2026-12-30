import {
  ContentFormatEnum,
  type StoredContent,
  updateContent,
} from '../common/content/contentFormat';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isOpen, onAlias, visibleToStudents } from './assignment-opening.rule';
import { BeforeOpenEnum } from './enums/beforeOpen.enum';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import {
  EntityManager,
  type EntityDTO,
  type Loaded,
  wrap,
} from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import { getAssignmentAttachmentsFolder } from '../common/functions/storagePaths';
import { Assignment } from './entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { CoursesService } from '../courses/courses.service';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import { EventNotificationsService } from '../notifications/event-notifications.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { hasRole, isAdminOnly, Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CourseRole } from '../courses/enums/course-role.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { isSolutionComplete } from '../steps/step-completion.rule';
import { stepGrade } from '../steps/step-grade.rule';
import { AssignmentGradeOverride } from '../grade-overrides/entities/assignment-grade-override.entity';
import {
  assignmentOverrideDto,
  stepOverrideDto,
} from '../grade-overrides/dto/grade-override.dto';
import { loadOwnDueDates } from '../student-overrides/ownDueDates';
import { AssignmentDueDateOverride } from '../student-overrides/entities/assignment-due-date-override.entity';
import {
  attemptOverrideDto,
  dueDateOverrideDto,
} from '../student-overrides/dto/student-override.dto';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Step } from '../steps/entities/step.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { byName } from '../users/entities/user.entity';
import { gradedBySummary } from '../submissions/dto/submission-response.dto';
import { AssignmentStudentBreakdownDto } from './dto/assignment-student-breakdown.dto';
import {
  StudentAssignmentProgressResponseDto,
  StudentStepDetailDto,
} from './dto/student-assignment-progress.dto';
import {
  AssignmentProgressDto,
  LatestFeedbackDto,
  MyProgressDto,
  StudentCourseProgressDto,
} from './dto/progress-summary.dto';

// Enough to work out progress; what students handed in and their feedback stay in the database
export const PROGRESS_FIELDS = [
  'user',
  'step',
  'attempts',
  'isComplete',
  'gradeOverride',
  'extraAttempts',
  'submissions.grade',
  'submissions.createdAt',
] as const;
// What isSolutionComplete reads from a step, and the assignment it belongs to
const STEP_RULE_FIELDS = [
  'assignment',
  'points',
  'min_score',
  'max_attempts',
  'completionCriterion',
  'unlockedAttempts',
] as const;
/** One student's work on one step. */
interface StudentStepRow {
  step_id: number;
  user_id: number;
  attempts: number;
  is_complete: boolean;
  grade_override: number | null;
  extra_attempts: number | null;
  grades: (number | null)[];
}
type ProgressSolution = Loaded<
  Solution,
  'submissions',
  (typeof PROGRESS_FIELDS)[number]
>;

/** The assignment's instructions after a create or update. */
function instructionFields(
  current: StoredContent,
  dto: {
    instructions?: string | null;
    instructions_format?: ContentFormatEnum;
  },
) {
  const { format, content } = updateContent(
    current,
    { format: dto.instructions_format, content: dto.instructions },
    'instructions',
  );
  return { instructionsFormat: format, instructions: content };
}

/** An assignment as sent to the course's teacher and TAs. */
export type StaffAssignment = EntityDTO<Assignment> & {
  allowTaSimilarityResolution: boolean;
};

/** Adds the setting the entity hides from serialized responses. */
function withStaffFields(assignment: Assignment): StaffAssignment {
  return {
    ...wrap(assignment).toObject(),
    allowTaSimilarityResolution: assignment.allowTaSimilarityResolution,
  };
}

/** An assignment that opens once it is due would never take any work. */
function assertOpensBeforeDue(
  openDate: Date | string | null | undefined,
  dueDate: Date | string | null | undefined,
) {
  if (openDate && dueDate && new Date(openDate) >= new Date(dueDate)) {
    throw new BadRequestException('The open date must be before the due date.');
  }
}

/** Whether the student has tried a step. One whose submission is on hold has no attempts yet. */
function hasStarted(
  solution:
    { attempts: number; submissions: { readonly length: number } } | undefined,
): boolean {
  return (
    !!solution && (solution.attempts > 0 || solution.submissions.length > 0)
  );
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly em: EntityManager,
    private readonly coursesService: CoursesService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  async create(createAssignmentDto: CreateAssignmentDto, user: JwtPayload) {
    const courseDto = await this.coursesService.findOne(
      createAssignmentDto.course_id,
      user,
    );
    assertCourseNotArchived(courseDto);
    const course = this.em.getReference(Course, courseDto.id);
    assertOpensBeforeDue(
      createAssignmentDto.open_date,
      createAssignmentDto.due_date,
    );
    const assignment = this.em.create(Assignment, {
      title: createAssignmentDto.title,
      due_date: createAssignmentDto.due_date,
      open_date: createAssignmentDto.open_date,
      beforeOpen:
        createAssignmentDto.beforeOpen ?? BeforeOpenEnum.HIDE_ASSIGNMENT,
      course,
      visableToStudents: createAssignmentDto.visableToStudents ?? false,
      isClosed: createAssignmentDto.isClosed ?? false,
      allowLateSubmissions: createAssignmentDto.allowLateSubmissions ?? false,
      stepProgressionMode:
        createAssignmentDto.step_progression_mode ??
        StepProgressionModeEnum.FREE,
      allowTaSimilarityResolution:
        createAssignmentDto.allow_ta_similarity_resolution ?? false,
      ...instructionFields(
        { format: ContentFormatEnum.RICH_TEXT, content: null },
        createAssignmentDto,
      ),
    });
    this.em.persist(assignment);
    await this.em.flush();
    await this.eventNotifications.announceAssignment(assignment.id);
    return assignment;
  }

  async findAll(currentUser: JwtPayload, courseId?: number) {
    if (isAdminOnly(currentUser)) {
      return [];
    }

    const qb = this.em
      .createQueryBuilder(Assignment, 'a')
      .joinAndSelect('a.course', 'c')
      .leftJoin('c.memberships', 'cm', { user: currentUser.id });

    if (hasRole(currentUser, Role.TEACHER)) {
      qb.where({ 'c.teacher': currentUser.id });
    } else {
      qb.where({
        $and: [
          { 'cm.id': { $ne: null } },
          {
            $or: [
              { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
              onAlias('a', visibleToStudents()),
            ],
          },
        ],
      });
    }

    if (courseId !== undefined) {
      qb.andWhere({ 'c.id': courseId });
    } else {
      // Archived courses are hidden from cross-course lists; their own page still shows them
      qb.andWhere({ 'c.archivedAt': null });
    }

    const assignments = await qb.getResult();
    await loadOwnDueDates(this.em, assignments, currentUser.id);
    return assignments;
  }

  async findOne(id: number, currentUser: JwtPayload) {
    if (isAdminOnly(currentUser)) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    const qb = this.em
      .createQueryBuilder(Assignment, 'a')
      .joinAndSelect('a.course', 'c')
      .leftJoin('c.memberships', 'cm', { user: currentUser.id })
      .where({ 'a.id': id });

    if (hasRole(currentUser, Role.TEACHER)) {
      qb.andWhere({ 'c.teacher': currentUser.id });
    } else {
      qb.andWhere({
        $and: [
          { 'cm.id': { $ne: null } },
          {
            $or: [
              { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
              onAlias('a', visibleToStudents()),
            ],
          },
        ],
      });
    }

    const assignment = await qb.getSingleResult();

    if (!assignment) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    await loadOwnDueDates(this.em, [assignment], currentUser.id);
    return assignment;
  }

  /** An assignment for a response: with staff-only settings when the user is course staff. */
  async findOneForUser(
    id: number,
    currentUser: JwtPayload,
  ): Promise<Assignment | StaffAssignment> {
    const assignment = await this.findOne(id, currentUser);
    return (await this.isCourseStaff(assignment, currentUser))
      ? withStaffFields(assignment)
      : assignment;
  }

  async update(
    id: number,
    updateAssignmentDto: UpdateAssignmentDto,
    currentUser: JwtPayload,
  ) {
    const assignment = await this.findOne(id, currentUser);
    assertCourseNotArchived(assignment.course);
    const {
      step_progression_mode,
      course_id,
      instructions,
      instructions_format,
      allow_ta_similarity_resolution,
      ...rest
    } = updateAssignmentDto;
    if (course_id !== undefined && course_id !== assignment.course.id) {
      // Moving an assignment takes its students' work along, so only a teacher who owns
      // both courses may do it. findOne would accept any course a TA is a member of
      if (!hasRole(currentUser, Role.TEACHER)) {
        throw new ForbiddenException(
          'Only the course teacher can move an assignment',
        );
      }
      const courseDto = await this.coursesService.findOne(
        course_id,
        currentUser,
      );
      assertCourseNotArchived(courseDto);
      assignment.course = this.em.getReference(Course, courseDto.id);
    }
    if (rest.open_date !== undefined || rest.due_date !== undefined) {
      assertOpensBeforeDue(
        rest.open_date === undefined ? assignment.open_date : rest.open_date,
        rest.due_date === undefined ? assignment.due_date : rest.due_date,
      );
    }
    const previousDueDate = assignment.due_date;
    wrap(assignment).assign({
      ...rest,
      ...(step_progression_mode !== undefined && {
        stepProgressionMode: step_progression_mode,
      }),
      ...(allow_ta_similarity_resolution !== undefined && {
        allowTaSimilarityResolution: allow_ta_similarity_resolution,
      }),
      ...instructionFields(
        {
          format: assignment.instructionsFormat,
          content: assignment.instructions ?? null,
        },
        { instructions, instructions_format },
      ),
    });
    await this.em.flush();
    if (rest.due_date !== undefined) {
      await this.eventNotifications.notifyDueDateChanged(id, previousDueDate);
    }
    await this.eventNotifications.announceAssignment(id);
    return assignment;
  }

  /**
   * Whether the user teaches or TAs the course of an assignment they could open.
   * Course staff see draft steps, step grading notes and attachments on draft steps.
   */
  async isCourseStaff(
    assignment: Assignment,
    currentUser: JwtPayload,
  ): Promise<boolean> {
    if (
      hasRole(currentUser, Role.TEACHER) &&
      assignment.course.teacher.id === currentUser.id
    ) {
      return true;
    }
    const taCount = await this.em.count(CourseMembership, {
      course: assignment.course,
      user: currentUser.id,
      role: CourseMembershipRole.TEACHING_ASSISTANT,
    });
    return taCount > 0;
  }

  async remove(id: number, currentUser: JwtPayload) {
    const assignment = await this.findOne(id, currentUser);
    assertCourseNotArchived(assignment.course);

    try {
      this.em.remove(assignment);
      await this.em.flush();
      // Attachment rows went with the assignment (on delete cascade); clear their files too
      await fs.rm(getAssignmentAttachmentsFolder(id), {
        recursive: true,
        force: true,
      });
      return assignment;
    } catch {
      throw new ConflictException(
        `Assignment with id ${id} cannot be removed due to existing references`,
      );
    }
  }

  private async findAssignmentWithCourse(
    id: number,
    currentUser: JwtPayload,
  ): Promise<Assignment> {
    if (isAdminOnly(currentUser)) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    const assignment = await this.em.findOne(
      Assignment,
      { id },
      { populate: ['course', 'course.teacher'] },
    );

    if (!assignment) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    if (hasRole(currentUser, Role.TEACHER)) {
      if (assignment.course.teacher.id !== currentUser.id) {
        throw new ForbiddenException(
          'You do not have permission to view this assignment',
        );
      }
    } else {
      const membership = await this.em.findOne(CourseMembership, {
        course: { id: assignment.course.id },
        user: { id: currentUser.id },
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      });
      if (!membership) {
        throw new ForbiddenException(
          'You do not have permission to view this assignment',
        );
      }
    }

    return assignment;
  }

  async getStudentBreakdown(
    id: number,
    currentUser: JwtPayload,
  ): Promise<AssignmentStudentBreakdownDto[]> {
    const assignment = await this.findAssignmentWithCourse(id, currentUser);

    const steps = await this.em.find(
      Step,
      { assignment: { id } },
      {
        orderBy: { order: 'ASC' },
        populate: ['gradingType', 'submissionType'],
      },
    );

    const studentMemberships = await this.em.find(
      CourseMembership,
      {
        course: { id: assignment.course.id },
        role: CourseMembershipRole.STUDENT,
      },
      { populate: ['user'], orderBy: byName().map((key) => ({ user: key })) },
    );

    const stepIds = steps.map((s) => s.id);
    const studentIds = studentMemberships.map((m) => m.user.id);
    const solutions =
      stepIds.length > 0 && studentIds.length > 0
        ? await this.em.find(
            Solution,
            {
              step: { $in: stepIds },
              user: { $in: studentIds },
            },
            { populate: ['submissions'], fields: PROGRESS_FIELDS },
          )
        : [];
    const byStudent = new Map<number, ProgressSolution[]>();
    for (const solution of solutions) {
      const own = byStudent.get(solution.user.id) ?? [];
      own.push(solution);
      byStudent.set(solution.user.id, own);
    }

    const [overrides, dueDateOverrides] = await Promise.all([
      this.em.find(
        AssignmentGradeOverride,
        { assignment: id },
        { populate: ['overriddenBy'] },
      ),
      this.em.find(
        AssignmentDueDateOverride,
        { assignment: id },
        { populate: ['overriddenBy'] },
      ),
    ]);
    const overrideByStudent = new Map(overrides.map((o) => [o.user.id, o]));
    const dueDateOverrideByStudent = new Map(
      dueDateOverrides.map((o) => [o.user.id, o]),
    );

    return studentMemberships.map((m) => {
      const solutionMap = new Map(
        (byStudent.get(m.user.id) ?? []).map((sol) => [sol.step.id, sol]),
      );

      let completedSteps = 0;
      let isStarted = false;
      let firstIncompleteStep: Step | null = null;
      let hasStepAwaitingCheckoff = false;
      let awaitingCheckoffStepId: number | null = null;
      let pointsEarned = 0;
      let totalPoints = 0;

      for (const step of steps) {
        const stepMaxPoints = step.points ?? 0;
        totalPoints += stepMaxPoints;

        const solution = solutionMap.get(step.id);
        const isComplete = isSolutionComplete(step, solution);

        if (isComplete) {
          completedSteps++;
        } else if (!firstIncompleteStep) {
          firstIncompleteStep = step;
        }
        if (isComplete || hasStarted(solution)) isStarted = true;

        const subs = solution ? solution.submissions.getItems() : [];
        pointsEarned += stepGrade(step, solution, subs, isComplete).grade ?? 0;

        const isCheckoffStep =
          step.completionCriterion ===
            StepCompletionCriterionEnum.MANUAL_CHECKOFF ||
          step.gradingType?.type === GradingTypeEnum.CHECKOFF;

        if (isCheckoffStep && !isComplete && solution) {
          const hasUngraded = subs.some(
            (sub) => sub.grade === null || sub.grade === undefined,
          );
          if (hasUngraded && !hasStepAwaitingCheckoff) {
            hasStepAwaitingCheckoff = true;
            awaitingCheckoffStepId = step.id;
          }
        }
      }

      const totalSteps = steps.length;
      const isComplete = totalSteps > 0 && completedSteps === totalSteps;
      const progressPercent =
        totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
      const override = overrideByStudent.get(m.user.id);

      return {
        student: {
          id: m.user.id,
          email: m.user.email,
          firstName: m.user.firstName,
          lastName: m.user.lastName,
          role: m.role,
        },
        completedSteps,
        totalSteps,
        progressPercent,
        isComplete,
        isStarted,
        currentStepOrder: isComplete
          ? null
          : (firstIncompleteStep?.order ?? null),
        currentStepId: isComplete ? null : (firstIncompleteStep?.id ?? null),
        hasStepAwaitingCheckoff,
        awaitingCheckoffStepId,
        pointsEarned: override?.grade ?? pointsEarned,
        gradeOverride: assignmentOverrideDto(override, pointsEarned),
        dueDateOverride: dueDateOverrideDto(
          assignment,
          dueDateOverrideByStudent.get(m.user.id),
        ),
        totalPoints,
      };
    });
  }

  /**
   * How many of the course's students finished every step, per assignment: the count from
   * getStudentBreakdown without its rows. The caller checks access.
   */
  async completedCounts(assignmentIds: number[]): Promise<Map<number, number>> {
    if (assignmentIds.length === 0) return new Map();
    const [steps, rows] = await Promise.all([
      this.em.find(
        Step,
        { assignment: { $in: assignmentIds } },
        { fields: STEP_RULE_FIELDS },
      ),
      this.em.execute<StudentStepRow[]>(
        `select sol."step_id", sol."user_id", sol."attempts", sol."is_complete",
          sol."grade_override", sol."extra_attempts",
          coalesce((select json_agg(s."grade") from "submission" s
            where s."solution_id" = sol."id"), '[]'::json) as "grades"
        from "solution" sol
        join "step" st on st."id" = sol."step_id"
        join "assignment" a on a."id" = st."assignment_id"
        join "course_membership" m on m."course_id" = a."course_id"
          and m."user_id" = sol."user_id" and m."role" = '${CourseMembershipRole.STUDENT}'
        where a."id" in (${assignmentIds.map(() => '?').join(', ')})`,
        assignmentIds,
      ),
    ]);

    const rowByStudentStep = new Map(
      rows.map((row) => [`${row.user_id}:${row.step_id}`, row]),
    );
    const studentIds = [...new Set(rows.map((row) => row.user_id))];
    const hasFinished = (studentId: number, step: (typeof steps)[number]) => {
      const row = rowByStudentStep.get(`${studentId}:${step.id}`);
      return isSolutionComplete(
        step,
        row && {
          attempts: row.attempts,
          isComplete: row.is_complete,
          gradeOverride: row.grade_override,
          extraAttempts: row.extra_attempts,
          submissions: row.grades.map((grade) => ({ grade })),
        },
      );
    };
    return new Map(
      assignmentIds.map((id) => {
        const own = steps.filter((step) => step.assignment.id === id);
        const completed =
          own.length === 0
            ? []
            : studentIds.filter((studentId) =>
                own.every((step) => hasFinished(studentId, step)),
              );
        return [id, completed.length];
      }),
    );
  }

  /**
   * The signed-in user's progress on the published assignments of the courses they take as a
   * student (archived ones only when asked for by id), and the newest feedback they got.
   */
  async getMyProgress(
    user: JwtPayload,
    courseId?: number,
  ): Promise<MyProgressDto> {
    const assignments = await this.em.find(
      Assignment,
      {
        ...visibleToStudents(),
        course: {
          ...(courseId !== undefined ? { id: courseId } : { archivedAt: null }),
          memberships: {
            $some: { user: user.id, role: CourseMembershipRole.STUDENT },
          },
        },
      },
      { orderBy: { id: 'asc' }, fields: ['title', 'due_date', 'open_date'] },
    );
    // Nothing about the steps of one that hasn't opened, not even how many there are
    const openIds = assignments.filter((a) => isOpen(a)).map((a) => a.id);
    const items = await this.progressOf(user.id, assignments, {
      isDraft: false,
      assignmentIds: openIds,
    });
    return {
      items,
      latestFeedback: await this.latestFeedback(user.id, openIds),
    };
  }

  /** One student's progress on every assignment of a course, for its teacher and TAs. */
  async getStudentCourseProgress(
    courseId: number,
    studentId: number,
    user: JwtPayload,
  ): Promise<StudentCourseProgressDto> {
    const { role } = await this.coursesService.findCourseEntity(courseId, user);
    if (role !== CourseRole.TEACHER && role !== CourseRole.TEACHING_ASSISTANT) {
      throw new ForbiddenException(
        'You do not have permission to view student progress in this course',
      );
    }
    const membership = await this.em.findOne(
      CourseMembership,
      { course: courseId, user: studentId },
      { populate: ['user'] },
    );
    if (!membership) {
      throw new NotFoundException(
        `Student with id ${studentId} is not enrolled in this course`,
      );
    }
    const assignments = await this.em.find(
      Assignment,
      { course: courseId },
      { orderBy: { id: 'asc' }, fields: ['title', 'due_date'] },
    );
    return {
      student: {
        id: membership.user.id,
        email: membership.user.email,
        firstName: membership.user.firstName,
        lastName: membership.user.lastName,
        role: membership.role,
      },
      items: await this.progressOf(studentId, assignments),
    };
  }

  /** Steps done and points earned per assignment, in a few queries however many there are. */
  private async progressOf(
    studentId: number,
    assignments: { id: number; title: string; due_date?: Date }[],
    {
      // The rest are listed with no steps
      assignmentIds = assignments.map((a) => a.id),
      ...stepFilter
    }: { isDraft?: boolean; assignmentIds?: number[] } = {},
  ): Promise<AssignmentProgressDto[]> {
    if (assignments.length === 0) return [];
    const steps = await this.em.find(
      Step,
      { assignment: { $in: assignmentIds }, ...stepFilter },
      {
        orderBy: { order: 'ASC' },
        fields: [...STEP_RULE_FIELDS, 'gradePolicy'],
      },
    );
    const solutions = await this.em.find(
      Solution,
      { user: studentId, step: { $in: steps.map((s) => s.id) } },
      { populate: ['submissions'], fields: PROGRESS_FIELDS },
    );
    const solutionByStep = new Map(solutions.map((s) => [s.step.id, s]));
    const [overrides, dueDateOverrides] = await Promise.all([
      this.em.find(
        AssignmentGradeOverride,
        { user: studentId, assignment: { $in: assignments.map((a) => a.id) } },
        { populate: ['overriddenBy'] },
      ),
      this.em.find(
        AssignmentDueDateOverride,
        { user: studentId, assignment: { $in: assignments.map((a) => a.id) } },
        { populate: ['overriddenBy'] },
      ),
    ]);
    const overrideByAssignment = new Map(
      overrides.map((o) => [o.assignment.id, o]),
    );
    const dueDateOverrideByAssignment = new Map(
      dueDateOverrides.map((o) => [o.assignment.id, o]),
    );

    return assignments.map((assignment) => {
      const own = steps.filter((s) => s.assignment.id === assignment.id);
      let completedSteps = 0;
      let isStarted = false;
      let pointsEarned = 0;
      for (const step of own) {
        const solution = solutionByStep.get(step.id);
        const isComplete = isSolutionComplete(step, solution);
        if (isComplete) completedSteps++;
        if (isComplete || hasStarted(solution)) isStarted = true;
        const subs = solution ? solution.submissions.getItems() : [];
        pointsEarned += stepGrade(step, solution, subs, isComplete).grade ?? 0;
      }
      const override = overrideByAssignment.get(assignment.id);
      return {
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        completedSteps,
        totalSteps: own.length,
        progressPercent:
          own.length > 0 ? Math.round((completedSteps / own.length) * 100) : 0,
        isComplete:
          assignmentIds.includes(assignment.id) &&
          completedSteps === own.length,
        isStarted,
        pointsEarned: override?.grade ?? pointsEarned,
        gradeOverride: assignmentOverrideDto(override, pointsEarned),
        dueDate: assignment.due_date?.toISOString() ?? null,
        dueDateOverride: dueDateOverrideDto(
          assignment,
          dueDateOverrideByAssignment.get(assignment.id),
        ),
        totalPoints: own.reduce((sum, s) => sum + (s.points ?? 0), 0),
      };
    });
  }

  /** The newest feedback with something to read in it, across these assignments. */
  private async latestFeedback(
    studentId: number,
    assignmentIds: number[],
  ): Promise<LatestFeedbackDto | null> {
    if (assignmentIds.length === 0) return null;
    const [latest] = await this.em.execute<{ id: number }[]>(
      `select s."id" from "submission" s
        join "solution" sol on sol."id" = s."solution_id"
        join "step" st on st."id" = sol."step_id"
      where sol."user_id" = ? and st."is_draft" = false
        and st."assignment_id" in (${assignmentIds.map(() => '?').join(', ')})
        and trim(regexp_replace(s."feedback_html", '<[^>]*>', '', 'g')) <> ''
      order by coalesce(s."grading_finished_at", s."created_at") desc, s."id" desc
      limit 1`,
      [studentId, ...assignmentIds],
    );
    if (!latest) return null;
    const submission = await this.em.findOneOrFail(
      Submission,
      { id: latest.id },
      { populate: ['gradedBy', 'solution.step'] },
    );
    const date = submission.gradingFinishedAt ?? submission.createdAt!;
    return {
      assignmentId: submission.solution.step.assignment.id,
      feedbackHtml: submission.feedback_html,
      date: date.toISOString(),
      gradedBy: submission.gradedBy
        ? gradedBySummary(submission.gradedBy)
        : null,
    };
  }

  async getStudentSteps(
    id: number,
    studentId: number,
    currentUser: JwtPayload,
  ): Promise<StudentAssignmentProgressResponseDto> {
    const assignment = await this.findAssignmentWithCourse(id, currentUser);

    const studentMembership = await this.em.findOne(
      CourseMembership,
      {
        course: { id: assignment.course.id },
        user: { id: studentId },
      },
      { populate: ['user'] },
    );

    if (!studentMembership) {
      throw new NotFoundException(
        `Student with id ${studentId} is not enrolled in this course`,
      );
    }

    const steps = await this.em.find(
      Step,
      { assignment: { id } },
      {
        orderBy: { order: 'ASC' },
        populate: ['gradingType', 'submissionType'],
      },
    );

    const stepIds = steps.map((s) => s.id);
    const solutions =
      stepIds.length > 0
        ? await this.em.find(
            Solution,
            {
              step: { $in: stepIds },
              user: { id: studentId },
            },
            {
              populate: [
                'step',
                'submissions',
                'submissions.gradedBy',
                'gradeOverriddenBy',
                'extraAttemptsBy',
              ],
            },
          )
        : [];
    const solutionMap = new Map(solutions.map((sol) => [sol.step.id, sol]));
    const [override, dueDateOverride] = await Promise.all([
      this.em.findOne(
        AssignmentGradeOverride,
        { assignment: id, user: studentId },
        { populate: ['overriddenBy'] },
      ),
      this.em.findOne(
        AssignmentDueDateOverride,
        { assignment: id, user: studentId },
        { populate: ['overriddenBy'] },
      ),
    ]);

    let completedSteps = 0;
    let currentStepIndex = -1;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const sol = solutionMap.get(step.id);
      const isComplete = isSolutionComplete(step, sol);

      if (isComplete) {
        completedSteps++;
      } else if (currentStepIndex === -1) {
        currentStepIndex = i;
      }
    }

    const totalSteps = steps.length;
    const allComplete = totalSteps > 0 && completedSteps === totalSteps;
    const progressPercent =
      totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

    const stepDetails: StudentStepDetailDto[] = steps.map((step, index) => {
      const solution = solutionMap.get(step.id);
      const isComplete = isSolutionComplete(step, solution);

      const isUnlocked =
        assignment.stepProgressionMode === StepProgressionModeEnum.FREE ||
        index === 0 ||
        steps
          .slice(0, index)
          // Students don't see drafts, so those hold nothing back (see lockedStepIds)
          .filter((prev) => !prev.isDraft)
          .every((prev) => isSolutionComplete(prev, solutionMap.get(prev.id)));

      const isCurrent = !allComplete && currentStepIndex === index;

      const submissions = solution ? solution.submissions.getItems() : [];
      submissions.sort(
        (a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
      );

      const isCheckoffStep =
        step.completionCriterion ===
          StepCompletionCriterionEnum.MANUAL_CHECKOFF ||
        step.gradingType?.type === GradingTypeEnum.CHECKOFF;

      const hasAwaitingCheckoff =
        isCheckoffStep &&
        !isComplete &&
        submissions.some(
          (sub) => sub.grade === null || sub.grade === undefined,
        );

      const { grade, original } = stepGrade(
        step,
        solution,
        submissions,
        isComplete,
      );

      return {
        id: step.id,
        order: step.order,
        title: step.title,
        points: step.points,
        max_attempts: step.max_attempts,
        contentType: step.contentType,
        step_html: step.step_html,
        step_rich_text: step.step_rich_text,
        completionCriterion: step.completionCriterion,
        unlockedAttempts: step.unlockedAttempts,
        gradingType: {
          id: step.gradingType.id,
          type: step.gradingType.type,
        },
        submissionType: {
          id: step.submissionType.id,
          type: step.submissionType.type,
        },
        isComplete,
        isCurrent,
        isUnlocked,
        attempts: solution?.attempts ?? submissions.length,
        hasAwaitingCheckoff,
        score: grade ?? 0,
        gradeOverride: stepOverrideDto(solution, original),
        attemptOverride: attemptOverrideDto(step, solution),
        submissions: submissions.map((sub) => ({
          id: sub.id,
          content: sub.content,
          grade: sub.grade,
          feedback_html: sub.feedback_html,
          status: sub.status,
          gradingError: sub.gradingError,
          gradedBy: sub.gradedBy ? gradedBySummary(sub.gradedBy) : null,
          createdAt: sub.createdAt!,
          updatedAt: sub.updatedAt!,
        })),
      };
    });

    const activeStep =
      !allComplete && currentStepIndex >= 0 ? steps[currentStepIndex] : null;

    const totalPoints = steps.reduce((sum, s) => sum + (s.points ?? 0), 0);
    const pointsEarned = stepDetails.reduce(
      (sum, s) => sum + (s.score ?? 0),
      0,
    );

    return {
      student: {
        id: studentMembership.user.id,
        email: studentMembership.user.email,
        firstName: studentMembership.user.firstName,
        lastName: studentMembership.user.lastName,
        role: studentMembership.role,
      },
      assignmentId: assignment.id,
      assignmentTitle: assignment.title,
      stepProgressionMode: assignment.stepProgressionMode,
      totalSteps,
      completedSteps,
      progressPercent,
      pointsEarned: override?.grade ?? pointsEarned,
      gradeOverride: assignmentOverrideDto(override, pointsEarned),
      dueDate: assignment.due_date?.toISOString() ?? null,
      dueDateOverride: dueDateOverrideDto(assignment, dueDateOverride),
      totalPoints,
      isComplete: allComplete,
      currentStepId: activeStep?.id ?? null,
      currentStepOrder: activeStep?.order ?? null,
      steps: stepDetails,
    };
  }
}
