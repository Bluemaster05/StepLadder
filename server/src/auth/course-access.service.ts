import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Request } from 'express';
import { Course } from '../courses/entities/course.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Step } from '../steps/entities/step.entity';
import { Submission } from '../submissions/entities/submission.entity';

const COURSE_RESOURCES = [
  'courses',
  'assignments',
  'steps',
  'submissions',
] as const;
type CourseResource = (typeof COURSE_RESOURCES)[number];

const isCourseResource = (segment: string): segment is CourseResource =>
  (COURSE_RESOURCES as readonly string[]).includes(segment);

@Injectable()
export class CourseAccessService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Finds the course a request acts on, from the resource named in the route path
   * (e.g. /submissions/:id). Only the path is trusted: a course id in the query or body
   * could name a different course than the resource really belongs to.
   *
   * Returns null when the route names no course resource, and throws NotFound when it
   * names one that doesn't exist.
   */
  async resolveCourseIdFromRequest(req: Request): Promise<number | null> {
    const resource = this.resourceOf(req.path);
    const params = req.params as Record<string, string | undefined>;
    const id = this.toId(params.id) ?? this.toId(params.submissionId);
    if (!resource || id === null) {
      return null;
    }

    const courseId = await this.findCourseId(resource, id);
    if (courseId === null) {
      throw new NotFoundException(`${resource.slice(0, -1)} ${id} not found`);
    }
    return courseId;
  }

  private async findCourseId(
    resource: CourseResource,
    id: number,
  ): Promise<number | null> {
    switch (resource) {
      case 'courses': {
        const course = await this.em.findOne(Course, { id });
        return course?.id ?? null;
      }
      case 'assignments': {
        const assignment = await this.em.findOne(
          Assignment,
          { id },
          { populate: ['course'] },
        );
        return assignment?.course.id ?? null;
      }
      case 'steps': {
        const step = await this.em.findOne(
          Step,
          { id },
          { populate: ['assignment.course'] },
        );
        return step?.assignment.course.id ?? null;
      }
      case 'submissions': {
        const submission = await this.em.findOne(
          Submission,
          { id },
          { populate: ['solution.step.assignment.course'] },
        );
        return submission?.solution.step.assignment.course.id ?? null;
      }
    }
  }

  /** The first known resource segment of the path, e.g. "/api/steps/4/complete" → "steps". */
  private resourceOf(path: string | undefined): CourseResource | null {
    const resource = (path ?? '').split('/').find(isCourseResource);
    return resource ?? null;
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

  private toId(value: string | undefined): number | null {
    if (value === undefined || !/^\d+$/.test(value)) {
      return null;
    }
    return Number(value);
  }
}
