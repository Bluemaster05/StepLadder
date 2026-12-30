import { Injectable, Logger } from '@nestjs/common';
import { EntityManager, type FilterQuery } from '@mikro-orm/postgresql';
import { openToStudents } from '../assignments/assignment-opening.rule';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { stackOf } from '../logging/stackOf';
import { Step } from '../steps/entities/step.entity';
import { AssignmentDueDateOverride } from '../student-overrides/entities/assignment-due-date-override.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import {
  courseMemberPath,
  studentAssignmentPath,
  submissionPath,
  teacherAssignmentPath,
} from './clientPaths';
import { InAppNotificationsService } from './in-app-notifications.service';
import { inAppMessages } from './inAppMessages';
import { NotificationType } from './notificationTypes';

/** Assignments students can work on that they haven't been told about yet. */
export function toAnnounce(now: Date): FilterQuery<Assignment> {
  return {
    announcedAt: null,
    isClosed: false,
    course: { archivedAt: null },
    $and: [
      openToStudents(now),
      { $or: [{ due_date: null }, { due_date: { $gt: now } }] },
    ],
  };
}

const sameTime = (a?: Date | null, b?: Date | null) =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Notifications for things that aren't worth an email, so they only show in the app. Each
 * is a side task of the request that caused it: it logs its failures and never throws.
 */
@Injectable()
export class EventNotificationsService {
  private readonly logger = new Logger(EventNotificationsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly inApp: InAppNotificationsService,
  ) {}

  private async attempt(
    what: string,
    notify: (em: EntityManager) => Promise<unknown>,
  ): Promise<void> {
    try {
      // Its own copy, so nothing the request loaded or changed is mixed in
      await notify(this.em.fork());
    } catch (err) {
      this.logger.error(`Could not notify about ${what}`, stackOf(err));
    }
  }

  private async studentIds(
    em: EntityManager,
    courseId: number,
  ): Promise<number[]> {
    const memberships = await em.find(CourseMembership, {
      course: courseId,
      role: CourseMembershipRole.STUDENT,
    });
    return memberships.map((m) => m.user.id);
  }

  /** Tells the course's students about an assignment, once, if it is open to them now. */
  async announceAssignment(
    assignmentId: number,
    now = new Date(),
  ): Promise<void> {
    await this.attempt(`new assignment ${assignmentId}`, async (em) => {
      const assignment = await em.findOne(Assignment, {
        $and: [{ id: assignmentId }, toAnnounce(now)],
      });
      if (!assignment) return;
      const students = await this.studentIds(em, assignment.course.id);
      await this.inApp.deliver(
        NotificationType.NEW_ASSIGNMENT,
        students.map((userId) => ({
          ...inAppMessages.newAssignment(assignment.title),
          userId,
          courseId: assignment.course.id,
          dueAt: assignment.due_date,
          link: studentAssignmentPath(assignment.course.id, assignmentId),
          // In case the job and a request announce it at the same moment
          onceKey: `assignment:${assignmentId}`,
        })),
      );
      await em.nativeUpdate(
        Assignment,
        { id: assignmentId },
        { announcedAt: now },
      );
    });
  }

  /**
   * Tells the students who follow the class due date that it moved from `previous`. Skipped
   * for an assignment that isn't announced yet, as that notification has the due date.
   */
  async notifyDueDateChanged(
    assignmentId: number,
    previous: Date | null | undefined,
  ): Promise<void> {
    await this.attempt(`due date of ${assignmentId}`, async (em) => {
      const assignment = await em.findOne(Assignment, {
        ...openToStudents(),
        id: assignmentId,
        announcedAt: { $ne: null },
        isClosed: false,
        course: { archivedAt: null },
      });
      if (!assignment || sameTime(assignment.due_date, previous)) return;
      const [students, overrides] = [
        await this.studentIds(em, assignment.course.id),
        await em.find(AssignmentDueDateOverride, { assignment: assignmentId }),
      ];
      const hasOwn = new Set(overrides.map((o) => o.user.id));
      await this.sendDueDate(
        assignment,
        students.filter((id) => !hasOwn.has(id)),
        assignment.due_date ?? null,
      );
    });
  }

  /** Tells one student their own due date was set, moved or taken away again. */
  async notifyOwnDueDateChanged(
    assignmentId: number,
    studentId: number,
    previous: Date | null | undefined,
  ): Promise<void> {
    await this.attempt(`extension on ${assignmentId}`, async (em) => {
      const assignment = await em.findOne(Assignment, {
        ...openToStudents(),
        id: assignmentId,
        course: { archivedAt: null },
      });
      if (!assignment) return;
      const own = await em.findOne(AssignmentDueDateOverride, {
        assignment: assignmentId,
        user: studentId,
      });
      const dueAt = own?.dueDate ?? assignment.due_date ?? null;
      if (sameTime(dueAt, previous)) return;
      await this.sendDueDate(assignment, [studentId], dueAt);
    });
  }

  private async sendDueDate(
    assignment: Assignment,
    userIds: number[],
    dueAt: Date | null,
  ): Promise<void> {
    const text = dueAt
      ? inAppMessages.dueDateChanged(assignment.title)
      : inAppMessages.dueDateRemoved(assignment.title);
    await this.inApp.deliver(
      NotificationType.DUE_DATE_CHANGED,
      userIds.map((userId) => ({
        ...text,
        userId,
        courseId: assignment.course.id,
        dueAt,
        link: studentAssignmentPath(assignment.course.id, assignment.id),
      })),
    );
  }

  async notifyExtraAttempts(
    stepId: number,
    studentId: number,
    extraAttempts: number,
  ): Promise<void> {
    await this.attempt(`extra attempts on step ${stepId}`, async (em) => {
      const step = await this.visibleStep(em, stepId);
      if (!step) return;
      const { assignment } = step;
      await this.inApp.deliver(NotificationType.DUE_DATE_CHANGED, [
        {
          ...inAppMessages.extraAttempts(
            stepName(step),
            assignment.title,
            extraAttempts,
          ),
          userId: studentId,
          courseId: assignment.course.id,
          link: studentAssignmentPath(assignment.course.id, assignment.id),
        },
      ]);
    });
  }

  /** The teacher set a grade in place of the one the student earned on a step. */
  async notifyStepGradeChanged(
    stepId: number,
    studentId: number,
    grade: number,
  ): Promise<void> {
    await this.attempt(`grade change on step ${stepId}`, async (em) => {
      const step = await this.visibleStep(em, stepId);
      if (!step) return;
      const { assignment } = step;
      await this.sendGradeChange(
        assignment,
        studentId,
        `${stepName(step)} in ${assignment.title}`,
        grade,
        step.points,
      );
    });
  }

  /** The teacher set a grade in place of the one the student earned on an assignment. */
  async notifyAssignmentGradeChanged(
    assignmentId: number,
    studentId: number,
    grade: number,
    points: number,
  ): Promise<void> {
    await this.attempt(`grade change on ${assignmentId}`, async (em) => {
      const assignment = await em.findOne(Assignment, {
        ...openToStudents(),
        id: assignmentId,
      });
      if (!assignment) return;
      await this.sendGradeChange(
        assignment,
        studentId,
        assignment.title,
        grade,
        points,
      );
    });
  }

  private async sendGradeChange(
    assignment: Assignment,
    userId: number,
    work: string,
    grade: number,
    points: number,
  ): Promise<void> {
    await this.inApp.deliver(NotificationType.GRADE_POSTED, [
      {
        ...inAppMessages.gradeChanged(work, grade, points),
        userId,
        courseId: assignment.course.id,
        link: studentAssignmentPath(assignment.course.id, assignment.id),
      },
    ]);
  }

  private async visibleStep(em: EntityManager, stepId: number) {
    return await em.findOne(
      Step,
      { id: stepId, isDraft: false, assignment: openToStudents() },
      { populate: ['assignment'] },
    );
  }

  async notifyCourseAdded(
    userId: number,
    courseId: number,
    role: CourseMembershipRole,
  ): Promise<void> {
    await this.sendCourseRole(
      userId,
      courseId,
      role,
      inAppMessages.courseAdded,
    );
  }

  async notifyCourseRoleChanged(
    userId: number,
    courseId: number,
    role: CourseMembershipRole,
  ): Promise<void> {
    await this.sendCourseRole(
      userId,
      courseId,
      role,
      inAppMessages.courseRoleChanged,
    );
  }

  private async sendCourseRole(
    userId: number,
    courseId: number,
    role: CourseMembershipRole,
    text: typeof inAppMessages.courseAdded,
  ): Promise<void> {
    await this.attempt(`membership of course ${courseId}`, async (em) => {
      const course = await em.findOneOrFail(Course, { id: courseId });
      await this.inApp.deliver(NotificationType.COURSE_ADDED, [
        {
          ...text(course.title, role),
          userId,
          courseId,
          link: courseMemberPath(courseId, role),
        },
      ]);
    });
  }

  /**
   * Tells the course's teacher and TAs that a student's work couldn't be autograded. At most
   * once a day for each step, as a broken grader fails for the whole class.
   */
  async notifyGradingFailed(
    submissionId: number,
    now = new Date(),
  ): Promise<void> {
    await this.attempt(`failed grading of ${submissionId}`, async (em) => {
      const work = await this.studentWork(em, submissionId);
      if (!work) return;
      const { step, course, assistants } = work;
      const graders = [
        { userId: course.teacher.id, section: 'teacher' as const },
        ...assistants.map((userId) => ({ userId, section: 'ta' as const })),
      ];
      await this.inApp.deliver(
        NotificationType.GRADING_FAILED,
        graders.map(({ userId, section }) => ({
          ...inAppMessages.gradingFailed(stepName(step), step.assignment.title),
          userId,
          courseId: course.id,
          link: submissionPath(section, submissionId),
          onceKey: `step:${step.id}:${now.toISOString().slice(0, 10)}`,
        })),
      );
    });
  }

  /**
   * Tells the course's teacher that a student's work waits for the grader check, which only
   * they can run. At most once a day for each step.
   */
  async notifyGradingHeld(
    submissionId: number,
    now = new Date(),
  ): Promise<void> {
    await this.attempt(`held grading of ${submissionId}`, async (em) => {
      const work = await this.studentWork(em, submissionId);
      if (!work) return;
      const { step, course } = work;
      await this.inApp.deliver(NotificationType.GRADING_FAILED, [
        {
          ...inAppMessages.gradingHeld(stepName(step), step.assignment.title),
          userId: course.teacher.id,
          courseId: course.id,
          link: teacherAssignmentPath(course.id, step.assignment.id),
          onceKey: `held:${step.id}:${now.toISOString().slice(0, 10)}`,
        },
      ]);
    });
  }

  /** A submission's step, course and TAs, or null when its author isn't a student there. */
  private async studentWork(em: EntityManager, submissionId: number) {
    const submission = await em.findOneOrFail(
      Submission,
      { id: submissionId },
      {
        populate: ['solution.step.assignment.course'],
        fields: [
          'solution.user',
          'solution.step.title',
          'solution.step.order',
          'solution.step.assignment.title',
          'solution.step.assignment.course.teacher',
        ],
      },
    );
    const { step, user: author } = submission.solution;
    const { course } = step.assignment;
    const memberships = await em.find(CourseMembership, {
      course: course.id,
      $or: [
        { role: CourseMembershipRole.TEACHING_ASSISTANT },
        { user: author.id },
      ],
    });
    // Teachers and TAs trying a step see its error right there
    const isStudentWork = memberships.some(
      (m) => m.user.id === author.id && m.role === CourseMembershipRole.STUDENT,
    );
    if (!isStudentWork) return null;
    const assistants = memberships
      .filter((m) => m.role === CourseMembershipRole.TEACHING_ASSISTANT)
      .map((m) => m.user.id);
    return { step, course, assistants };
  }

  /** Tells the platform admins, except whoever sent it, about feedback on StepLadder. */
  async notifyUserFeedback(senderId: number, message: string): Promise<void> {
    await this.attempt('user feedback', async (em) => {
      const admins = await em.find(
        User,
        {
          roles: { $contains: [Role.PLATFORM_ADMIN] },
          id: { $ne: senderId },
        },
        { fields: ['id'] },
      );
      await this.inApp.deliver(
        NotificationType.USER_FEEDBACK,
        admins.map(({ id }) => ({
          ...inAppMessages.userFeedback(message),
          userId: id,
          link: '/admin/feedback',
        })),
      );
    });
  }
}

function stepName(step: Pick<Step, 'title' | 'order'>): string {
  return step.title || `Step ${step.order}`;
}
