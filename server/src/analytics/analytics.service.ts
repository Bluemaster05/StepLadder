import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { AssignmentsService } from '../assignments/assignments.service';
import { openToStudents } from '../assignments/assignment-opening.rule';
import { Assignment } from '../assignments/entities/assignment.entity';
import { exportFileName } from '../common/functions/exportFileName';
import { type CsvValue, toCsv } from '../common/functions/toCsv';
import { PageQueryDto, pageOf } from '../common/dto/page.dto';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { CoursesService } from '../courses/courses.service';
import { Step } from '../steps/entities/step.entity';
import { AnalyticsDataService } from './analyticsData.service';
import {
  analyzeAssignment,
  type AssignmentWork,
  completionsOf,
  handedInOf,
  workByStudent,
} from './assignmentAnalytics';
import { analyzeCourse, type AssignmentResult } from './courseAnalytics';
import type {
  AnalyticsAssignmentDto,
  AssignmentAnalyticsDto,
  CourseAnalyticsDto,
  StepAnalyticsDto,
  TimelineDto,
} from './dto/analytics.dto';
import { feedbackThemes } from './feedbackThemes';
import { localClock } from './localTime';
import { analyzeStep } from './stepAnalytics';

const DEFAULT_TIME_ZONE = 'UTC';

const assignmentInfo = (assignment: Assignment): AnalyticsAssignmentDto => ({
  id: assignment.id,
  title: assignment.title,
  courseId: assignment.course.id,
  courseTitle: assignment.course.title,
  dueDate: assignment.due_date ?? null,
  isPublished: assignment.visableToStudents,
});

/**
 * Analytics for the teacher who owns a course. Everything is worked out when it is asked for:
 * one assignment is a few thousand short rows, and grades change under it all the time.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly em: EntityManager,
    private readonly data: AnalyticsDataService,
    private readonly assignments: AssignmentsService,
    private readonly courses: CoursesService,
  ) {}

  async assignment(
    id: number,
    user: JwtPayload,
    timeZone = DEFAULT_TIME_ZONE,
  ): Promise<AssignmentAnalyticsDto> {
    const clock = localClock(timeZone);
    const { assignment, work } = await this.load(id, user);
    return {
      assignment: assignmentInfo(assignment),
      ...analyzeAssignment(work, clock, Date.now()),
    };
  }

  async step(
    stepId: number,
    user: JwtPayload,
    timeZone = DEFAULT_TIME_ZONE,
  ): Promise<StepAnalyticsDto> {
    const clock = localClock(timeZone);
    const step = await this.em.findOne(
      Step,
      { id: stepId },
      { fields: ['assignment'] },
    );
    if (!step) throw new NotFoundException(`Step ${stepId} not found`);
    const { assignment, work } = await this.load(step.assignment.id, user);
    const studentIds = work.students.map((s) => s.id);
    const numbers = analyzeStep(work, stepId, clock);
    if (!numbers) {
      throw new NotFoundException(`Step ${stepId} is a draft`);
    }
    const [feedback, errors] = await Promise.all([
      this.data.feedbackOn(stepId, studentIds),
      this.data.errorsOn(stepId, studentIds),
    ]);
    return {
      assignment: assignmentInfo(assignment),
      ...numbers,
      errors,
      feedback: feedbackThemes(feedback),
    };
  }

  async course(
    id: number,
    user: JwtPayload,
    timeZone = DEFAULT_TIME_ZONE,
  ): Promise<CourseAnalyticsDto> {
    const clock = localClock(timeZone);
    const { course } = await this.courses.findCourseEntity(id, user);
    const students = await this.data.studentsOf(id);
    // Drafts and assignments that haven't opened have no work. Undated ones go last, as Postgres sorts nulls
    const assignments = await this.em.find(
      Assignment,
      { course: id, ...openToStudents() },
      { populate: ['course'], orderBy: { due_date: 'asc', id: 'asc' } },
    );
    const now = Date.now();
    const results: AssignmentResult[] = [];
    // One at a time, so a big course's attempts aren't all in memory together
    for (const assignment of assignments) {
      const work = await this.data.workOn(assignment, students);
      const byStudent = workByStudent(work);
      results.push({
        assignment: assignmentInfo(assignment),
        numbers: analyzeAssignment(work, clock, now, byStudent),
        attempts: handedInOf(work).map(({ at, userId }) => ({ at, userId })),
        completions: completionsOf(byStudent),
      });
    }
    return {
      courseId: course.id,
      courseTitle: course.title,
      ...analyzeCourse(students, results, clock, now),
    };
  }

  /** Every attempt of a page of students, in the order they started. */
  async timeline(
    id: number,
    user: JwtPayload,
    query: PageQueryDto,
  ): Promise<TimelineDto> {
    const { work } = await this.load(id, user);
    const rows = workByStudent(work)
      .map(({ student, steps }) => ({
        ...student,
        events: steps
          .flatMap((s) => {
            const marked =
              s.attempts.length === 0 && s.completedAt !== null
                ? [{ at: s.completedAt, percent: null }]
                : [];
            const attempts = s.attempts.map(({ at, grade }) => ({
              at,
              percent:
                grade === null || !s.step.points
                  ? null
                  : Math.round((grade / s.step.points) * 100),
            }));
            return [...marked, ...attempts].map((event) => ({
              ...event,
              stepId: s.step.id,
              completedStep: event.at === s.completedAt,
            }));
          })
          .sort((a, b) => a.at - b.at),
      }))
      .filter((row) => row.events.length > 0)
      .sort((a, b) => a.events[0].at - b.events[0].at);

    const { info, offset } = pageOf(query, rows.length);
    const last = rows.map((r) => r.events[r.events.length - 1].at);
    return {
      ...info,
      from: rows.length > 0 ? new Date(rows[0].events[0].at) : null,
      to: rows.length > 0 ? new Date(Math.max(...last)) : null,
      items: rows.slice(offset, offset + info.pageSize).map((row) => ({
        ...row,
        events: row.events.map((e) => ({ ...e, at: new Date(e.at) })),
      })),
    };
  }

  /** One row per student with every number the assignment page shows about them. */
  async export(
    id: number,
    user: JwtPayload,
  ): Promise<{ fileName: string; csv: string }> {
    const { assignment, students, steps } = await this.assignment(id, user);
    const header = [
      'Last name',
      'First name',
      'Email',
      'Progress',
      'Grade %',
      'Steps completed',
      'Attempts',
      'Minutes',
      'Started',
      'Finished',
      'Flags',
      ...steps.flatMap((s) => {
        const name = `Step ${s.number}${s.title ? ` ${s.title}` : ''}`;
        return [`${name}: grade %`, `${name}: attempts`, `${name}: minutes`];
      }),
    ];
    const rows = students.map((s): CsvValue[] => [
      s.lastName,
      s.firstName,
      s.email,
      s.progress,
      s.percent,
      s.completedSteps,
      s.attempts,
      s.minutes,
      s.startedAt?.toISOString() ?? null,
      s.finishedAt?.toISOString() ?? null,
      s.flags.join(' '),
      ...s.cells.flatMap((c) => [c.percent, c.attempts, c.minutes]),
    ]);
    return {
      fileName: exportFileName(`${assignment.title} analytics`, '.csv'),
      csv: toCsv([header, ...rows]),
    };
  }

  private async load(
    id: number,
    user: JwtPayload,
  ): Promise<{ assignment: Assignment; work: AssignmentWork }> {
    const assignment = await this.assignments.findOne(id, user);
    const students = await this.data.studentsOf(assignment.course.id);
    return { assignment, work: await this.data.workOn(assignment, students) };
  }
}
