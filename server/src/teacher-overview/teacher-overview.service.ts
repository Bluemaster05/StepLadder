import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Assignment } from '../assignments/entities/assignment.entity';
import { AssignmentsService } from '../assignments/assignments.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { CoursesService } from '../courses/courses.service';
import { Course } from '../courses/entities/course.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GraderConfigsService } from '../grader-configs/grader-configs.service';
import { GraderQueueService } from '../grader-queue/grader-queue.service';
import { GradingRunGroupByEnum } from '../grading-runs/dto/grading-runs-query.dto';
import { GradingRunsService } from '../grading-runs/grading-runs.service';
import { Role } from '../users/enums/role.enum';
import {
  TeacherDashboardDto,
  TeacherPeopleDto,
  TeacherPersonDto,
} from './dto/teacher-overview.dto';

/** Rows in the dashboard's upcoming assignments table, the only ones that show progress. */
const UPCOMING_ROWS = 4;
const RUN_GROUP_ROWS = 3;
const GRADER_CONFIG_ROWS = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface PersonRow {
  membership_id: number;
  course_id: number;
  role: CourseMembershipRole;
  joined_at: Date | string;
  user_id: number;
  email: string;
  first_name: string;
  last_name: string;
  roles: Role[];
  created_at: Date | string | null;
}

// Raw SQL may return timestamps as Date objects or as strings, depending on the driver
const toIso = (value: Date | string) => new Date(value).toISOString();

/**
 * What the pages over all of a teacher's courses show, in one request each. Asking course by
 * course takes more requests, and more time, with every course they add.
 */
@Injectable()
export class TeacherOverviewService {
  constructor(
    private readonly em: EntityManager,
    private readonly coursesService: CoursesService,
    private readonly assignmentsService: AssignmentsService,
    private readonly graderQueue: GraderQueueService,
    private readonly gradingRuns: GradingRunsService,
    private readonly graderConfigs: GraderConfigsService,
  ) {}

  async dashboard(user: JwtPayload, today: Date): Promise<TeacherDashboardDto> {
    const [courses, assignments] = await Promise.all([
      this.em.find(
        Course,
        { teacher: user.id, archivedAt: null },
        { fields: ['title'] },
      ),
      this.em.find(
        Assignment,
        {
          visableToStudents: true,
          course: { teacher: user.id, archivedAt: null },
        },
        {
          fields: ['title', 'due_date', 'course'],
          orderBy: { due_date: 'asc nulls last', id: 'asc' },
        },
      ),
    ]);
    const upcoming = assignments
      .filter(({ due_date }) => !due_date || due_date >= today)
      .slice(0, UPCOMING_ROWS);

    const [memberCounts, completed, gradingCounts, runGroups, runs, configs] =
      await Promise.all([
        this.coursesService.memberCounts(courses.map((course) => course.id)),
        this.assignmentsService.completedCounts(upcoming.map((a) => a.id)),
        this.graderQueue.counts(user, {}),
        this.gradingRuns.groups(user, {
          by: GradingRunGroupByEnum.ASSIGNMENT,
          limit: RUN_GROUP_ROWS,
          mine: true,
        }),
        this.gradingRuns.summary(user, {
          from: new Date(Date.now() - WEEK_MS),
          mine: true,
        }),
        this.graderConfigs.list(user),
      ]);

    const titleByCourse = new Map(courses.map((c) => [c.id, c.title]));
    const publishedIds = new Set(assignments.map((a) => a.id));
    return {
      courses: courses.map(({ id }) => ({
        courseId: id,
        studentCount: memberCounts.get(id)?.students ?? 0,
      })),
      assignments: assignments.map((a) => ({
        id: a.id,
        title: a.title,
        courseId: a.course.id,
        courseTitle: titleByCourse.get(a.course.id) ?? '',
        dueDate: a.due_date?.toISOString() ?? null,
      })),
      completion: upcoming.map(({ id }) => ({
        assignmentId: id,
        completedCount: completed.get(id) ?? 0,
      })),
      needsGrading: gradingCounts.steps
        .filter((step) => publishedIds.has(step.assignmentId))
        .reduce((sum, step) => sum + step.needsGrading, 0),
      runGroups,
      runCounts: runs.counts,
      graderConfigs: [...configs]
        .sort((a, b) => b.usageCount - a.usageCount)
        .slice(0, GRADER_CONFIG_ROWS)
        .map(({ id, name, description, usageCount }) => ({
          id,
          name,
          description,
          usageCount,
        })),
      graderConfigCount: configs.length,
    };
  }

  /** Everyone in the teacher's current courses, with the courses each person is in. */
  async people(user: JwtPayload): Promise<TeacherPeopleDto> {
    const [rows, invites] = await Promise.all([
      this.em.execute<PersonRow[]>(
        `select m."id" as "membership_id", m."course_id", m."role", m."created_at" as "joined_at",
          u."id" as "user_id", u."email", u."first_name", u."last_name",
          to_json(u."roles") as "roles", u."created_at"
        from "course_membership" m
        join "course" c on c."id" = m."course_id"
        join "user" u on u."id" = m."user_id"
        where c."teacher_id" = ? and c."archived_at" is null
        order by m."id"`,
        [user.id],
      ),
      this.em.execute<TeacherPeopleDto['invites']>(
        `select i."course_id" as "courseId", count(*)::int as "count"
        from "course_invite" i join "course" c on c."id" = i."course_id"
        where c."teacher_id" = ? and c."archived_at" is null
        group by i."course_id"`,
        [user.id],
      ),
    ]);

    const people = new Map<number, TeacherPersonDto>();
    for (const row of rows) {
      let person = people.get(row.user_id);
      if (!person) {
        person = {
          userId: row.user_id,
          email: row.email,
          firstName: row.first_name,
          lastName: row.last_name,
          roles: row.roles,
          createdAt: row.created_at && toIso(row.created_at),
          enrollments: [],
        };
        people.set(row.user_id, person);
      }
      person.enrollments.push({
        membershipId: row.membership_id,
        courseId: row.course_id,
        role: row.role,
        joinedAt: toIso(row.joined_at),
      });
    }
    return { people: [...people.values()], invites };
  }
}
