import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Request } from 'express';
import { Course } from '../courses/entities/course.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Step } from '../steps/entities/step.entity';
import { Submission } from '../submissions/entities/submission.entity';

@Injectable()
export class CourseAccessService {
  constructor(private readonly em: EntityManager) {}

  async resolveCourseIdFromRequest(req: Request): Promise<number | null> {
    const params = req.params as Record<string, string | undefined>;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const query = (req.query ?? {}) as Record<
      string,
      string | string[] | undefined
    >;

    const directCourseId =
      this.toNumber(params.courseId) ??
      this.toNumber(params.course_id) ??
      this.toNumber(body.courseId) ??
      this.toNumber(body.course_id) ??
      this.toNumber(query.courseId) ??
      this.toNumber(query.course_id);

    if (directCourseId) {
      return directCourseId;
    }

    const baseUrl = req.originalUrl || req.path || req.url || req.baseUrl || '';
    const id = this.toNumber(params.id);

    if (baseUrl.includes('/courses') && id) {
      return id;
    }

    if (baseUrl.includes('/assignments')) {
      if (id) {
        const assignment = await this.em.findOne(
          Assignment,
          { id },
          { populate: ['course'] },
        );
        return assignment?.course?.id ?? null;
      }
      const bodyAssignmentId =
        this.toNumber(body.assignment_id) ?? this.toNumber(body.assignmentId);
      if (bodyAssignmentId) {
        const assignment = await this.em.findOne(
          Assignment,
          { id: bodyAssignmentId },
          { populate: ['course'] },
        );
        return assignment?.course?.id ?? null;
      }
    }

    if (baseUrl.includes('/steps')) {
      if (id) {
        const step = await this.em.findOne(
          Step,
          { id },
          { populate: ['assignment.course'] },
        );
        return step?.assignment?.course?.id ?? null;
      }
      const bodyAssignmentId =
        this.toNumber(body.assignment_id) ?? this.toNumber(body.assignmentId);
      if (bodyAssignmentId) {
        const assignment = await this.em.findOne(
          Assignment,
          { id: bodyAssignmentId },
          { populate: ['course'] },
        );
        return assignment?.course?.id ?? null;
      }
      const bodyStepId =
        this.toNumber(body.step_id) ?? this.toNumber(body.stepId);
      if (bodyStepId) {
        const step = await this.em.findOne(
          Step,
          { id: bodyStepId },
          { populate: ['assignment.course'] },
        );
        return step?.assignment?.course?.id ?? null;
      }
    }

    if (baseUrl.includes('/submissions')) {
      const submissionId = id ?? this.toNumber(params.submissionId);
      if (submissionId) {
        const submission = await this.em.findOne(
          Submission,
          { id: submissionId },
          { populate: ['solution.step.assignment.course'] },
        );
        return submission?.solution?.step?.assignment?.course?.id ?? null;
      }
      const stepId =
        this.toNumber(body.step_id) ??
        this.toNumber(body.stepId) ??
        this.toNumber(query.step_id) ??
        this.toNumber(query.stepId) ??
        this.toNumber(params.step_id) ??
        this.toNumber(params.stepId);
      if (stepId) {
        const step = await this.em.findOne(
          Step,
          { id: stepId },
          { populate: ['assignment.course'] },
        );
        return step?.assignment?.course?.id ?? null;
      }
    }

    return null;
  }

  async userHasRoleForCourse(
    userId: number,
    courseId: number,
    roles: CourseMembershipRole[],
  ): Promise<boolean> {
    if (roles.length === 0) {
      return false;
    }

    const membership = await this.em.findOne(CourseMembership, {
      user: userId,
      course: courseId,
      role: { $in: roles },
    });

    return !!membership;
  }

  async userOwnsCourse(userId: number, courseId: number): Promise<boolean> {
    const course = await this.em.findOne(Course, {
      id: courseId,
      teacher: { id: userId },
    });
    return !!course;
  }

  private toNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }
}
