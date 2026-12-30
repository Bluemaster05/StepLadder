import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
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
} from './dto/grader-queue-query.dto';
import {
  GraderQueueCountsDto,
  GraderQueueDetailDto,
  GraderQueueItemDto,
  GraderQueueResponseDto,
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
    const first =
      query.openFirst && page.length > 0
        ? await this.detail(user, page[0].solution_id)
        : null;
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
      ...(query.openFirst && { first }),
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

  /** One row with every attempt, and the student's other steps in the assignment. */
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

    const [attempts, otherRows, steps, step] = await Promise.all([
      this.em.fork().find(
        Submission,
        { solution: solutionId },
        {
          populate: ['solution', 'gradedBy'],
          orderBy: { createdAt: 'desc', id: 'desc' },
        },
      ),
      this.em.execute<ItemRow[]>(
        `select ${ITEM_COLUMNS} ${QUEUE_FROM} where a."id" = ? and u."id" = ?`,
        [row.assignment_id, row.student_id],
      ),
      this.em.execute<{ id: number; order: number; title: string | null }[]>(
        `select "id", "order", "title" from "step" where "assignment_id" = ? order by "order", "id"`,
        [row.assignment_id],
      ),
      this.stepsService.findOneForUser(row.step_id, user),
    ]);
    const itemByStep = new Map(otherRows.map((r) => [r.step_id, toItem(r)]));

    return {
      item: toItem(row),
      canOverrideGrade: hasRole(user, Role.TEACHER) && !row.course_archived_at,
      step,
      attempts: attempts.map(withGraderSummary),
      studentSteps: steps.map((s) => ({
        stepId: s.id,
        stepOrder: s.order,
        stepTitle: s.title,
        item: itemByStep.get(s.id) ?? null,
      })),
    };
  }
}
