import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { pageOf } from '../common/dto/page.dto';
import { containing } from '../common/functions/containing';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { StepsService } from '../steps/steps.service';
import { Submission } from '../submissions/entities/submission.entity';
import { withGraderSummary } from '../submissions/dto/submission-response.dto';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { fullNameSql } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';
import {
  GraderQueueQueryDto,
  GraderQueueScopeQueryDto,
  GraderQueueSortEnum,
  GraderQueueStateEnum,
  GraderQueueStudentsQueryDto,
  GraderQueueStudentWorkQueryDto,
} from './dto/grader-queue-query.dto';
import {
  GraderQueueCountsDto,
  GraderQueueDetailDto,
  GraderQueueItemDto,
  GraderQueueResponseDto,
  GraderQueueStudentAssignmentDto,
  GraderQueueStudentsResponseDto,
  GraderQueueStudentWorkDto,
  GraderQueueTotalsDto,
} from './dto/grader-queue.dto';
import { decodeCursor, encodeCursor, SORT_KEYS } from './queueCursor';

const DEFAULT_PAGE_SIZE = 50;

// One row per student and step that has an attempt, with the latest attempt as l
const QUEUE_FROM = `
  from "solution" sol
  join "step" st on st."id" = sol."step_id"
  join "assignment" a on a."id" = st."assignment_id"
  join "course" c on c."id" = a."course_id"
  join "user" u on u."id" = sol."user_id"
  join lateral (
    select s.* from "submission" s where s."solution_id" = sol."id"
    order by s."created_at" desc, s."id" desc limit 1
  ) l on true`;

const STUDENT_NAME = fullNameSql('u');

// The course's teacher or a TA, trying a step out (students removed since don't count)
const IS_STAFF_AUTHOR = `((sol."user_id" = c."teacher_id" or exists (
  select 1 from "course_membership" m
  where m."course_id" = c."id" and m."user_id" = sol."user_id"))
  and not exists (
  select 1 from "course_membership" m
  where m."course_id" = c."id" and m."user_id" = sol."user_id" and m."role" = '${CourseMembershipRole.STUDENT}'))`;

const ITEM_COLUMNS = `
  sol."id" as "solution_id", st."id" as "step_id", st."order" as "step_order",
  st."title" as "step_title", st."points" as "step_points",
  (select gt."type" from "grading_type" gt where gt."id" = st."grading_type_id") as "grading_type",
  a."id" as "assignment_id", a."title" as "assignment_title",
  c."id" as "course_id", c."title" as "course_title", c."archived_at" as "course_archived_at",
  u."id" as "student_id", ${STUDENT_NAME} as "student_name", u."email" as "student_email",
  (select count(*)::int from "submission" s where s."solution_id" = sol."id") as "attempt_count",
  sol."grade_override",
  sol."extra_attempts",
  l."id" as "latest_id", l."grade", l."status", l."grading_error", l."created_at",
  l."grading_queued_at", l."grading_started_at", l."grading_finished_at",
  ${IS_STAFF_AUTHOR} as "is_staff_submission"`;

// The same rows for the steps in "visible" (see scope), with only what finding and counting
// them needs. The latest attempt's columns all come from submission_solution_latest_index:
// reading the attempts themselves (answers and feedback) is what makes this slow
const WORK_FROM = `
  from "visible" v
  join "solution" sol on sol."step_id" = v."step_id"
  join lateral (
    select s."id", s."grade", s."status", s."created_at" from "submission" s
    where s."solution_id" = sol."id"
    order by s."created_at" desc, s."id" desc limit 1
  ) l on true`;

// Members of the visible courses, looked up once instead of once per row
const isAuthorIn = (members: string) =>
  `(v."course_id", sol."user_id") in (
    select m."course_id", m."user_id" from "course_membership" m
    where m."course_id" in (select "course_id" from "visible")${members})`;

// Students removed from a course keep their work, but it leaves the queue
const IS_CURRENT_AUTHOR = `(sol."user_id" = v."teacher_id" or ${isAuthorIn('')})`;

const IS_STUDENT_AUTHOR = isAuthorIn(
  ` and m."role" = '${CourseMembershipRole.STUDENT}'`,
);

// What students can see: a published step (st) of a published assignment (a)
const IS_PUBLISHED = `(a."visable_to_students" and not st."is_draft")`;

// The app's order for people: by last name, or first name for accounts without one
const LAST_NAME_FIRST = `lower(coalesce(nullif(u."last_name", ''), u."first_name")), lower(u."first_name")`;

// The tables each sort's keys come from, besides the ones in WORK_FROM
const TITLE_JOINS = `
  join "step" st on st."id" = v."step_id"
  join "assignment" a on a."id" = st."assignment_id"
  join "course" c on c."id" = a."course_id"`;
const SORT_JOINS: Record<GraderQueueSortEnum, string> = {
  [GraderQueueSortEnum.RECENT]: '',
  [GraderQueueSortEnum.WAITING]: '',
  [GraderQueueSortEnum.ASSIGNMENT]: TITLE_JOINS,
  [GraderQueueSortEnum.STEP]: `${TITLE_JOINS}
  join "user" u on u."id" = sol."user_id"`,
};

type Timestamp = Date | string;

interface ItemRow {
  solution_id: number;
  step_id: number;
  step_order: number;
  step_title: string | null;
  step_points: number;
  grading_type: GradingTypeEnum;
  assignment_id: number;
  assignment_title: string;
  course_id: number;
  course_title: string;
  course_archived_at?: Timestamp | null;
  student_id: number;
  student_name: string;
  student_email: string;
  attempt_count: number;
  grade_override: number | null;
  extra_attempts: number | null;
  latest_id: number;
  grade: number | null;
  status: GradingStatusEnum;
  grading_error: string | null;
  created_at: Timestamp;
  grading_queued_at: Timestamp | null;
  grading_started_at: Timestamp | null;
  grading_finished_at: Timestamp | null;
  is_staff_submission: boolean;
}

interface StudentRow {
  course_id: number;
  course_title: string;
  student_id: number;
  student_name: string;
  student_email: string;
  needs_grading: number;
  graded: number;
  steps: number;
  oldest_waiting_at: Timestamp | null;
}

interface StudentStepRow {
  id: number;
  order: number;
  title: string | null;
  points: number;
  is_published: boolean;
  assignment_id: number;
  assignment_title: string;
}

interface PersonRow {
  course_title: string;
  archived_at: Timestamp | null;
  student_name: string;
  student_email: string;
  /** Null for the course's teacher */
  role: CourseMembershipRole | null;
}

interface SqlWhere {
  sql: string;
  params: unknown[];
}

/** The steps to look at, as a "with" clause for WORK_FROM, and which of their rows. */
interface Scope {
  visible: SqlWhere;
  where: SqlWhere;
}

// Raw SQL may return timestamps as Date objects or as strings, depending on the driver
function toIso(value: Timestamp): string {
  return new Date(value).toISOString();
}

function toItem(row: ItemRow): GraderQueueItemDto {
  return {
    solutionId: row.solution_id,
    stepId: row.step_id,
    stepOrder: row.step_order,
    stepTitle: row.step_title,
    stepPoints: row.step_points,
    gradingType: row.grading_type,
    assignmentId: row.assignment_id,
    assignmentTitle: row.assignment_title,
    courseId: row.course_id,
    courseTitle: row.course_title,
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    isStaffSubmission: row.is_staff_submission,
    attemptCount: row.attempt_count,
    gradeOverride: row.grade_override,
    extraAttempts: row.extra_attempts,
    latest: {
      id: row.latest_id,
      grade: row.grade,
      status: row.status,
      gradingError: row.grading_error,
      createdAt: toIso(row.created_at),
      gradingQueuedAt: row.grading_queued_at && toIso(row.grading_queued_at),
      gradingStartedAt: row.grading_started_at && toIso(row.grading_started_at),
      gradingFinishedAt:
        row.grading_finished_at && toIso(row.grading_finished_at),
    },
  };
}

/**
 * What the grader pages list: one row per student and step, a page at a time, in courses the
 * user teaches or TAs. Anyone else gets empty lists.
 */
@Injectable()
export class GraderQueueService {
  constructor(
    private readonly em: EntityManager,
    private readonly stepsService: StepsService,
  ) {}

  /** Courses whose work the user grades. The same rule as opening a submission. */
  private accessWhere(user: JwtPayload): SqlWhere {
    if (hasRole(user, Role.TEACHER)) {
      return { sql: 'c."teacher_id" = ?', params: [user.id] };
    }
    return {
      sql: `exists (select 1 from "course_membership" m
        where m."course_id" = c."id" and m."user_id" = ? and m."role" = ?)`,
      params: [user.id, CourseMembershipRole.TEACHING_ASSISTANT],
    };
  }

  private scope(
    user: JwtPayload,
    query: GraderQueueScopeQueryDto &
      Pick<GraderQueueQueryDto, 'stepId' | 'search' | 'manualOnly'>,
  ): Scope {
    const access = this.accessWhere(user);
    const clauses = [access.sql];
    const params = [...access.params];
    const add = (sql: string, ...values: unknown[]) => {
      clauses.push(sql);
      params.push(...values);
    };
    if (query.courseId) add('c."id" = ?', query.courseId);
    if (query.assignmentId) add('a."id" = ?', query.assignmentId);
    if (query.stepId) add('st."id" = ?', query.stepId);
    if (query.manualOnly) {
      add(
        `st."grading_type_id" in (select gt."id" from "grading_type" gt where gt."type" = ?)`,
        GradingTypeEnum.CHECKOFF,
      );
    }
    // Archived courses are hidden from cross-course lists; their own pages still work
    if (!query.courseId && !query.assignmentId && !query.stepId) {
      add('c."archived_at" is null');
    }
    const visible = {
      sql: `with "visible" as materialized (
        select st."id" as "step_id", a."id" as "assignment_id", c."id" as "course_id", c."teacher_id"
        from "step" st
        join "assignment" a on a."id" = st."assignment_id"
        join "course" c on c."id" = a."course_id"
        where ${clauses.join(' and ')}
      )`,
      params,
    };

    const search = query.search?.trim();
    if (!search)
      return { visible, where: { sql: IS_CURRENT_AUTHOR, params: [] } };
    const pattern = containing(search);
    return {
      visible,
      where: {
        sql: `${IS_CURRENT_AUTHOR} and sol."user_id" in (
          select u."id" from "user" u where u."email" ilike ? or ${STUDENT_NAME} ilike ?)`,
        params: [pattern, pattern],
      },
    };
  }

  async list(
    user: JwtPayload,
    query: GraderQueueQueryDto,
  ): Promise<GraderQueueResponseDto> {
    const { visible, where } = this.scope(user, query);
    const state = query.state ?? GraderQueueStateEnum.NEEDS_GRADING;
    const sort = query.sort ?? GraderQueueSortEnum.RECENT;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const keys = SORT_KEYS[sort];

    const clauses = [
      where.sql,
      state === GraderQueueStateEnum.GRADED
        ? 'l."grade" is not null'
        : 'l."grade" is null',
    ];
    const params = [...visible.params, ...where.params];
    if (query.cursor) {
      clauses.push(
        `(${keys.map((key) => key.sql).join(', ')}) > (${keys.map((key) => `?::${key.cast}`).join(', ')})`,
      );
      params.push(...decodeCursor(sort, query.cursor));
    }

    const keyColumns = keys
      .map((key, i) => `(${key.sql})::text as "key_${i}"`)
      .join(', ');
    const orderBy = keys.map((key) => key.sql).join(', ');
    const [rows, totals] = await Promise.all([
      // The page is picked first, so only its rows are joined to what the list shows
      this.em.execute<(ItemRow & Record<`key_${number}`, string>)[]>(
        `${visible.sql}, "page" as materialized (
          select sol."id" ${WORK_FROM} ${SORT_JOINS[sort]}
          where ${clauses.join(' and ')}
          order by ${orderBy} limit ?
        )
        select ${ITEM_COLUMNS}, ${keyColumns} ${QUEUE_FROM}
        where sol."id" in (select "id" from "page") order by ${orderBy}`,
        [...params, limit + 1],
      ),
      this.em.execute<GraderQueueTotalsDto[]>(
        `${visible.sql} select count(*) filter (where l."grade" is null)::int as "needsGrading",
          count(*) filter (where l."grade" is not null)::int as "graded"
        ${WORK_FROM} where ${where.sql}`,
        [...visible.params, ...where.params],
      ),
    ]);

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toItem),
      nextCursor:
        rows.length > limit
          ? encodeCursor(
              sort,
              keys.map((_, i) => last[`key_${i}`]),
            )
          : null,
      totals: totals[0],
    };
  }

  /** How much work each step has, without loading any of it. */
  async counts(
    user: JwtPayload,
    query: GraderQueueScopeQueryDto,
  ): Promise<GraderQueueCountsDto> {
    const { visible, where } = this.scope(user, query);
    const steps = await this.em.execute<GraderQueueCountsDto['steps']>(
      `${visible.sql} select v."course_id" as "courseId", v."assignment_id" as "assignmentId", v."step_id" as "stepId",
        count(*) filter (where l."grade" is null)::int as "needsGrading",
        count(*) filter (where ${IS_STUDENT_AUTHOR})::int as "studentsSubmitted",
        count(*) filter (where l."status" in ('${GradingStatusEnum.QUEUED}', '${GradingStatusEnum.RUNNING}'))::int as "autograding"
      ${WORK_FROM} where ${where.sql}
      group by v."course_id", v."assignment_id", v."step_id" order by v."step_id"`,
      [...visible.params, ...where.params],
    );
    return {
      steps,
      needsGrading: steps.reduce((sum, step) => sum + step.needsGrading, 0),
    };
  }

  /** The students of the scope's courses, with their counts over the scope's steps. */
  async students(
    user: JwtPayload,
    query: GraderQueueStudentsQueryDto,
  ): Promise<GraderQueueStudentsResponseDto> {
    const { visible } = this.scope(user, { ...query, search: undefined });
    const clauses = [
      'm."course_id" in (select "course_id" from "visible")',
      'm."role" = ?',
    ];
    const params: unknown[] = [...visible.params, CourseMembershipRole.STUDENT];
    const search = query.search?.trim();
    if (search) {
      clauses.push(`(u."email" ilike ? or ${STUDENT_NAME} ilike ?)`);
      params.push(containing(search), containing(search));
    }
    const from = `from "course_membership" m
      join "course" c on c."id" = m."course_id"
      join "user" u on u."id" = m."user_id"
      where ${clauses.join(' and ')}`;

    const [{ total }] = await this.em.execute<{ total: number }[]>(
      `${visible.sql} select count(*)::int as "total" ${from}`,
      params,
    );
    const { info, offset } = pageOf(query, total);
    const rows = await this.em.execute<StudentRow[]>(
      `${visible.sql}, "waiting" as materialized (
        select distinct v."course_id" ${WORK_FROM}
        where l."grade" is null and ${IS_CURRENT_AUTHOR}
      ), "page" as materialized (
        select c."id" as "course_id", c."title" as "course_title", u."id" as "student_id",
          ${STUDENT_NAME} as "student_name", u."email" as "student_email",
          row_number() over (
            order by c."id" in (select "course_id" from "waiting") desc, c."title", c."id", ${LAST_NAME_FIRST}, u."id"
          ) as "place"
        ${from} order by "place" limit ? offset ?
      ), "work" as (
        select v."course_id", sol."user_id",
          count(*) filter (where l."grade" is null)::int as "needs_grading",
          count(*) filter (where l."grade" is not null)::int as "graded",
          count(*) filter (where not ${IS_PUBLISHED})::int as "unpublished",
          min(l."created_at") filter (where l."grade" is null) as "oldest_waiting_at"
        ${WORK_FROM}
        join "step" st on st."id" = v."step_id"
        join "assignment" a on a."id" = v."assignment_id"
        where (v."course_id", sol."user_id") in (select "course_id", "student_id" from "page")
        group by v."course_id", sol."user_id"
      ), "published" as (
        select v."course_id", count(*)::int as "steps" from "visible" v
        join "step" st on st."id" = v."step_id"
        join "assignment" a on a."id" = v."assignment_id"
        where ${IS_PUBLISHED} group by v."course_id"
      )
      select p.*, coalesce(w."needs_grading", 0) as "needs_grading",
        coalesce(w."graded", 0) as "graded", w."oldest_waiting_at",
        coalesce(pub."steps", 0) + coalesce(w."unpublished", 0) as "steps"
      from "page" p
      left join "work" w on w."course_id" = p."course_id" and w."user_id" = p."student_id"
      left join "published" pub on pub."course_id" = p."course_id"
      order by p."place"`,
      [...params, info.pageSize, offset],
    );
    return {
      ...info,
      items: rows.map((row) => ({
        courseId: row.course_id,
        courseTitle: row.course_title,
        studentId: row.student_id,
        studentName: row.student_name,
        studentEmail: row.student_email,
        needsGrading: row.needs_grading,
        graded: row.graded,
        steps: row.steps,
        oldestWaitingAt: row.oldest_waiting_at && toIso(row.oldest_waiting_at),
      })),
    };
  }

  /** Every step of a course with one person's work on it. Attempts load a step at a time. */
  async studentWork(
    user: JwtPayload,
    studentId: number,
    { courseId, assignmentId }: GraderQueueStudentWorkQueryDto,
  ): Promise<GraderQueueStudentWorkDto> {
    const access = this.accessWhere(user);
    const [person] = await this.em.execute<PersonRow[]>(
      `select c."title" as "course_title", c."archived_at", ${STUDENT_NAME} as "student_name",
        u."email" as "student_email", m."role"
      from "course" c
      join "user" u on u."id" = ?
      left join "course_membership" m on m."course_id" = c."id" and m."user_id" = u."id"
      where c."id" = ? and ${access.sql} and (m."id" is not null or c."teacher_id" = u."id")`,
      [studentId, courseId, ...access.params],
    );
    if (!person) {
      throw new NotFoundException('Student not found');
    }

    const inAssignment = assignmentId ? ' and a."id" = ?' : '';
    const scopeParams = assignmentId ? [courseId, assignmentId] : [courseId];
    const [steps, rows] = await Promise.all([
      this.em.execute<StudentStepRow[]>(
        `select st."id", st."order", st."title", st."points", ${IS_PUBLISHED} as "is_published",
          a."id" as "assignment_id", a."title" as "assignment_title"
        from "step" st join "assignment" a on a."id" = st."assignment_id"
        where a."course_id" = ?${inAssignment}
        order by a."due_date" asc nulls last, a."id", st."order", st."id"`,
        scopeParams,
      ),
      this.em.execute<ItemRow[]>(
        `select ${ITEM_COLUMNS} ${QUEUE_FROM}
        where c."id" = ?${inAssignment} and u."id" = ?`,
        [...scopeParams, studentId],
      ),
    ]);

    const itemByStep = new Map(rows.map((row) => [row.step_id, toItem(row)]));
    const assignments = new Map<number, GraderQueueStudentAssignmentDto>();
    for (const step of steps) {
      const item = itemByStep.get(step.id) ?? null;
      if (!item && !step.is_published) continue;
      const assignment = assignments.get(step.assignment_id) ?? {
        assignmentId: step.assignment_id,
        assignmentTitle: step.assignment_title,
        steps: [],
      };
      assignments.set(step.assignment_id, assignment);
      assignment.steps.push({
        stepId: step.id,
        stepOrder: step.order,
        stepTitle: step.title,
        stepPoints: step.points,
        item,
      });
    }

    return {
      courseId,
      courseTitle: person.course_title,
      studentId,
      studentName: person.student_name,
      studentEmail: person.student_email,
      isStaff: person.role !== CourseMembershipRole.STUDENT,
      canOverrideGrade: hasRole(user, Role.TEACHER) && !person.archived_at,
      assignments: [...assignments.values()],
    };
  }

  /** One row with every attempt. */
  async detail(
    user: JwtPayload,
    solutionId: number,
  ): Promise<GraderQueueDetailDto> {
    const access = this.accessWhere(user);
    const [row] = await this.em.execute<ItemRow[]>(
      `select ${ITEM_COLUMNS} ${QUEUE_FROM} where ${access.sql} and sol."id" = ?`,
      [...access.params, solutionId],
    );
    if (!row) {
      throw new NotFoundException('Submission not found');
    }

    const [attempts, step] = await Promise.all([
      this.em.fork().find(
        Submission,
        { solution: solutionId },
        {
          populate: ['solution', 'gradedBy'],
          orderBy: { createdAt: 'desc', id: 'desc' },
        },
      ),
      this.stepsService.findOneForUser(row.step_id, user),
    ]);

    return {
      item: toItem(row),
      canOverrideGrade: hasRole(user, Role.TEACHER) && !row.course_archived_at,
      step,
      attempts: attempts.map(withGraderSummary),
    };
  }
}
