import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Assignment } from '../assignments/entities/assignment.entity';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Step } from '../steps/entities/step.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { StepCompletionService } from '../submissions/step-completion.service';
import { User } from '../users/entities/user.entity';
import { AssignmentDueDateOverride } from './entities/assignment-due-date-override.entity';
import { EventNotificationsService } from '../notifications/event-notifications.service';

/**
 * Sets and removes per-student attempt and due-date overrides.
 * The controller's guard has already checked the user's role in the course.
 */
@Injectable()
export class StudentOverridesService {
  constructor(
    private readonly em: EntityManager,
    private readonly stepCompletionService: StepCompletionService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  async setExtraAttempts(
    stepId: number,
    studentId: number,
    extraAttempts: number,
    user: JwtPayload,
  ): Promise<void> {
    const step = await this.em.findOneOrFail(Step, stepId, {
      populate: ['assignment.course'],
    });
    assertCourseNotArchived(step.assignment.course);
    await this.assertEnrolledStudent(step.assignment.course.id, studentId);

    if (step.max_attempts == null) {
      throw new BadRequestException(
        'This step already allows unlimited attempts.',
      );
    }

    let solution = await this.em.findOne(Solution, {
      step: stepId,
      user: studentId,
    });
    if (!solution) {
      solution = this.em.create(Solution, {
        step,
        user: this.em.getReference(User, studentId),
        attempts: 0,
        isComplete: false,
      });
      this.em.persist(solution);
    }

    const isIncrease = extraAttempts > (solution.extraAttempts ?? 0);
    solution.extraAttempts = extraAttempts;
    solution.extraAttemptsBy = this.em.getReference(User, user.id);
    solution.extraAttemptsAt = new Date();
    await this.em.flush();

    // Extra attempts may reopen a step that had completed only by hitting max_attempts
    await this.stepCompletionService.evaluateStepCompletion(solution);
    if (isIncrease) {
      await this.eventNotifications.notifyExtraAttempts(
        stepId,
        studentId,
        extraAttempts,
      );
    }
  }

  async clearExtraAttempts(stepId: number, studentId: number): Promise<void> {
    const step = await this.em.findOne(Step, stepId, {
      populate: ['assignment.course'],
    });
    assertCourseNotArchived(step?.assignment?.course);
    const solution = await this.em.findOne(Solution, {
      step: stepId,
      user: studentId,
    });
    if (!solution) return;

    solution.extraAttempts = null;
    solution.extraAttemptsBy = null;
    solution.extraAttemptsAt = null;
    await this.em.flush();

    // Returning to the base attempt limit may finish the step if attempts >= max_attempts
    await this.stepCompletionService.evaluateStepCompletion(solution);
  }

  async resetCooldown(stepId: number, studentId: number): Promise<void> {
    const step = await this.em.findOneOrFail(Step, stepId, {
      populate: ['assignment.course'],
    });
    assertCourseNotArchived(step.assignment.course);
    await this.em.nativeUpdate(
      Solution,
      { step: stepId, user: studentId },
      { cooldownResetAt: new Date() },
    );
  }

  async setDueDate(
    assignmentId: number,
    studentId: number,
    dueDateIso: string,
    user: JwtPayload,
  ): Promise<void> {
    const assignment = await this.em.findOneOrFail(Assignment, assignmentId, {
      populate: ['course'],
    });
    assertCourseNotArchived(assignment.course);
    await this.assertEnrolledStudent(assignment.course.id, studentId);

    const dueDate = new Date(dueDateIso);
    if (Number.isNaN(dueDate.getTime())) {
      throw new BadRequestException('Due date must be a valid date.');
    }

    const previous = await this.ownDueDate(assignmentId, studentId);
    await this.em.upsert(
      AssignmentDueDateOverride,
      {
        assignment: assignmentId,
        user: studentId,
        dueDate,
        overriddenBy: user.id,
        overriddenAt: new Date(),
      },
      { onConflictFields: ['assignment', 'user'] },
    );
    await this.eventNotifications.notifyOwnDueDateChanged(
      assignmentId,
      studentId,
      previous ?? assignment.due_date,
    );
  }

  async clearDueDate(assignmentId: number, studentId: number): Promise<void> {
    const assignment = await this.em.findOne(Assignment, assignmentId, {
      populate: ['course'],
    });
    assertCourseNotArchived(assignment?.course);
    const previous = await this.ownDueDate(assignmentId, studentId);
    await this.em.nativeDelete(AssignmentDueDateOverride, {
      assignment: assignmentId,
      user: studentId,
    });
    if (previous) {
      await this.eventNotifications.notifyOwnDueDateChanged(
        assignmentId,
        studentId,
        previous,
      );
    }
  }

  private async ownDueDate(
    assignmentId: number,
    studentId: number,
  ): Promise<Date | null> {
    // Not kept in memory, so the upsert that follows can't change it
    const override = await this.em.fork().findOne(AssignmentDueDateOverride, {
      assignment: assignmentId,
      user: studentId,
    });
    return override?.dueDate ?? null;
  }

  private async assertEnrolledStudent(courseId: number, studentId: number) {
    const enrolled = await this.em.count(CourseMembership, {
      course: courseId,
      user: studentId,
      role: CourseMembershipRole.STUDENT,
    });
    if (enrolled === 0) {
      throw new NotFoundException(
        `Student with id ${studentId} is not enrolled in this course`,
      );
    }
  }
}
