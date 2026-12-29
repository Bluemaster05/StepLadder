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
import { EventNotificationsService } from '../notifications/event-notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentGradeOverride } from './entities/assignment-grade-override.entity';

function assertWithin(grade: number, points: number) {
  if (grade > points) {
    throw new BadRequestException(`Grade can't be more than ${points}.`);
  }
}

/**
 * Sets and removes the grades a teacher gives in place of the earned ones. The attempts' own
 * grades are never touched. The controller's guard has already checked that the user teaches
 * the course.
 */
@Injectable()
export class GradeOverridesService {
  constructor(
    private readonly em: EntityManager,
    private readonly stepCompletionService: StepCompletionService,
    private readonly notificationsService: NotificationsService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  async setForStep(
    stepId: number,
    studentId: number,
    grade: number,
    user: JwtPayload,
  ): Promise<void> {
    const solution = await this.findSolution(stepId, studentId);
    assertCourseNotArchived(solution.step.assignment?.course);
    assertWithin(grade, solution.step.points);
    solution.gradeOverride = grade;
    solution.gradeOverriddenBy = this.em.getReference(User, user.id);
    solution.gradeOverriddenAt = new Date();
    await this.em.flush();
    // The new grade may pass or fail the step
    await this.stepCompletionService.evaluateStepCompletion(solution);
    const told = await this.notificationsService.notifyAssignmentGraded(
      solution.step.assignment.id,
      studentId,
    );
    if (!told.inApp) {
      await this.eventNotifications.notifyStepGradeChanged(
        stepId,
        studentId,
        grade,
      );
    }
  }

  async clearForStep(stepId: number, studentId: number): Promise<void> {
    const solution = await this.findSolution(stepId, studentId);
    assertCourseNotArchived(solution.step.assignment?.course);
    solution.gradeOverride = null;
    solution.gradeOverriddenBy = null;
    solution.gradeOverriddenAt = null;
    await this.em.flush();
    await this.stepCompletionService.evaluateStepCompletion(solution);
  }

  async setForAssignment(
    assignmentId: number,
    studentId: number,
    grade: number,
    user: JwtPayload,
  ): Promise<void> {
    const assignment = await this.em.findOneOrFail(Assignment, assignmentId, {
      populate: ['course'],
    });
    assertCourseNotArchived(assignment.course);
    const enrolled = await this.em.count(CourseMembership, {
      course: assignment.course,
      user: studentId,
      role: CourseMembershipRole.STUDENT,
    });
    if (enrolled === 0) {
      throw new NotFoundException(
        `Student with id ${studentId} is not enrolled in this course`,
      );
    }
    const steps = await this.em.find(
      Step,
      { assignment: assignmentId },
      { fields: ['points'] },
    );
    const points = steps.reduce((sum, step) => sum + step.points, 0);
    assertWithin(grade, points);
    await this.em.upsert(
      AssignmentGradeOverride,
      {
        assignment: assignmentId,
        user: studentId,
        grade,
        overriddenBy: user.id,
        overriddenAt: new Date(),
      },
      { onConflictFields: ['assignment', 'user'] },
    );
    await this.eventNotifications.notifyAssignmentGradeChanged(
      assignmentId,
      studentId,
      grade,
      points,
    );
  }

  async clearForAssignment(
    assignmentId: number,
    studentId: number,
  ): Promise<void> {
    const assignment = await this.em.findOne(Assignment, assignmentId, {
      populate: ['course'],
    });
    assertCourseNotArchived(assignment?.course);
    await this.em.nativeDelete(AssignmentGradeOverride, {
      assignment: assignmentId,
      user: studentId,
    });
  }

  private async findSolution(stepId: number, studentId: number) {
    const solution = await this.em.findOne(
      Solution,
      { step: stepId, user: studentId },
      { populate: ['step', 'step.assignment.course'] },
    );
    if (!solution) {
      throw new NotFoundException(
        'This student has not started this step yet.',
      );
    }
    return solution;
  }
}
