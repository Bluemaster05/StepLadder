import { fullNameSql } from '../users/entities/user.entity';
import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import path from 'path';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { queuePositions } from '../common/functions/queuePositions';
import { hasAnyRole, hasRole, Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import {
  FINAL_GRADING_STATUSES,
  GradingStatusEnum,
} from '../submissions/enums/gradingStatus.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  isFileSubmissionType,
  originalSubmissionFileName,
  submissionFileMimeType,
} from '../submissions/submissionFiles';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Submission } from '../submissions/entities/submission.entity';
import { SubmissionsService } from '../submissions/submissions.service';
import { GradingQueueService } from '../submissions/grading-queue.service';
import {
  getActivityLogsDir,
  getGradingFilesDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';
import { GradingRun } from './entities/grading-run.entity';
import { GradingRunTriggerEnum } from './enums/gradingRunTrigger.enum';
import { GradingRunPhaseEnum } from './enums/gradingRunPhase.enum';
import {
  GradingRunGroupByEnum,
  GradingRunGroupsQueryDto,
  GradingRunsFilterQueryDto,
  GradingRunsListQueryDto,
  GradingRunsScopeQueryDto,
} from './dto/grading-runs-query.dto';
import {
  GradingHealthDto,
  GradingRunDetailDto,
  GradingRunGroupDto,
  GradingRunListItemDto,
  GradingRunListResponseDto,
  GradingRunsSummaryDto,
  RerunRunResponseDto,
  RerunLatestResponseDto,
  SubmissionDetailDto,
} from './dto/grading-run.dto';

const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_GROUPS = 20;
const MAX_SUBMISSION_TEXT_CHARS = 64 * 1024;

// Joins from a submission (s) to everything the views show and scoping needs
const SUBMISSION_PARENT_JOINS = `
  join "solution" sol on sol."id" = s."solution_id"
  join "user" u on u."id" = sol."user_id"
  join "step" st on st."id" = sol."step_id"
  join "assignment" a on a."id" = st."assignment_id"
  join "course" c on c."id" = a."course_id"`;

// Every step with its assignment and course
const STEP_JOINS = `
  from "step" st
  join "assignment" a on a."id" = st."assignment_id"
  join "course" c on c."id" = a."course_id"`;

const RUN_JOINS = `
  from "grading_run" r
  join "submission" s on s."id" = r."submission_id"${SUBMISSION_PARENT_JOINS}`;

const SUBMISSION_JOINS = `
  from "submission" s${SUBMISSION_PARENT_JOINS}`;

// The submitting user is the course's teacher or one of its TAs
const IS_STAFF_SUBMISSION = `(sol."user_id" = c."teacher_id" or exists (
  select 1 from "course_membership" m2
  where m2."course_id" = c."id" and m2."user_id" = sol."user_id" and m2."role" = '${CourseMembershipRole.TEACHING_ASSISTANT}'))`;

// Submissions by a course's own teacher or TAs, e.g. trying out a grader
const STAFF_SUBMISSION_IDS = `
  select s2."id"
  from (
    select "id" as "course_id", "teacher_id" as "user_id" from "course"
    union all
    select "course_id", "user_id" from "course_membership"
    where "role" = '${CourseMembershipRole.TEACHING_ASSISTANT}'
  ) staff
  join "solution" sol2 on sol2."user_id" = staff."user_id"
  join "step" st2 on st2."id" = sol2."step_id"
  join "assignment" a2 on a2."id" = st2."assignment_id" and a2."course_id" = staff."course_id"
  join "submission" s2 on s2."solution_id" = sol2."id"`;

const STUDENT_NAME = fullNameSql('u');

const LIST_COLUMNS = `
  r."id", r."run_number", r."trigger", r."status", r."queued_at", r."started_at", r."finished_at",
  r."final_score", r."exit_code", r."timed_out", r."phase", r."error_reason", r."grader_file_name",
  st."grading_file_name" as "current_grader_file_name",
  s."id" as "submission_id", u."id" as "student_id", u."email" as "student_email",
  ${STUDENT_NAME} as "student_name",
  c."id" as "course_id", c."title" as "course_title", c."teacher_id" as "course_teacher_id",
  c."archived_at" as "course_archived_at",
  a."id" as "assignment_id", a."title" as "assignment_title",
  st."id" as "step_id", st."order" as "step_order", st."points" as "step_points",
  ${IS_STAFF_SUBMISSION} as "is_staff_submission"`;

const SUBMISSION_COLUMNS = `
  s."id", u."id" as "student_id", u."email" as "student_email",
  ${STUDENT_NAME} as "student_name",
  c."id" as "course_id", c."title" as "course_title",
  c."archived_at" as "course_archived_at",
  a."id" as "assignment_id", a."title" as "assignment_title",
  st."id" as "step_id", st."order" as "step_order", st."points" as "step_points",
  ${IS_STAFF_SUBMISSION} as "is_staff_submission"`;

interface SubmissionRow {
  id: number;
  student_id: number;
  student_email: string;
  student_name: string;
  course_id: number;
  course_title: string;
  course_archived_at?: Date | string | null;
  assignment_id: number;
  assignment_title: string;
  step_id: number;
  step_order: number;
  step_points: number;
  is_staff_submission: boolean;
}

interface SqlWhere {
  sql: string;
  params: unknown[];
}

interface ListRow {
  id: number;
  run_number: number;
  trigger: GradingRunTriggerEnum;
  status: GradingStatusEnum;
  queued_at: Date | string;
  started_at: Date | string | null;
  finished_at: Date | string | null;
  final_score: number | null;
  exit_code: number | null;
  timed_out: boolean;
  phase: GradingRunPhaseEnum | null;
  error_reason: string | null;
  grader_file_name: string | null;
  current_grader_file_name: string | null;
  submission_id: number;
  student_id: number;
  student_email: string;
  student_name: string;
  course_id: number;
  course_title: string;
  course_teacher_id: number;
  course_archived_at?: Date | string | null;
  assignment_id: number;
  assignment_title: string;
  step_id: number;
  step_order: number;
  step_points: number;
  is_staff_submission: boolean;
}

// Raw SQL may return timestamps as Date objects or as strings, depending on the driver
function toDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (!(value instanceof Date) && typeof value !== 'string') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function msBetween(from: Date, to: Date): number {
  return Math.max(0, to.getTime() - from.getTime());
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** The step is autograded and the submission isn't being graded. Needs solution.step.gradingType. */
function canRerun(submission: Submission): boolean {
  return (
    submission.solution.step.gradingType.type === GradingTypeEnum.AUTOGRADE &&
    FINAL_GRADING_STATUSES.includes(submission.status)
  );
}

/**
 * Read-side of grading runs for teachers and TAs: the runs table, summary, queue health,
 * one run's detail and logs, and downloading the files a run used. Runs are only visible
 * in courses the user teaches or TAs; students get 403.
 */
@Injectable()
export class GradingRunsService {
  private readonly logger = new Logger(GradingRunsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly submissionsService: SubmissionsService,
    private readonly gradingQueueService: GradingQueueService,
  ) {}

  /** Teachers and platform admins, or anyone who TAs at least one course. */
  private async requireStaff(user: JwtPayload) {
    if (hasAnyRole(user, Role.TEACHER, Role.PLATFORM_ADMIN)) {
      return;
    }
    const rows = await this.em.execute<{ n: number }[]>(
      `select count(*)::int as "n" from "course_membership" where "user_id" = ? and "role" = ?`,
      [user.id, CourseMembershipRole.TEACHING_ASSISTANT],
    );
    if (!rows[0] || rows[0].n === 0) {
      throw new ForbiddenException(
        'Only teachers and TAs can view grading runs',
      );
    }
  }

  /** Courses the user may see runs for. Uses table alias c. */
  private accessWhere(user: JwtPayload): SqlWhere {
    if (hasRole(user, Role.PLATFORM_ADMIN)) {
      return { sql: 'true', params: [] };
    }
    return {
      sql: `(c."teacher_id" = ? or exists (
        select 1 from "course_membership" m
        where m."course_id" = c."id" and m."user_id" = ? and m."role" = ?))`,
      params: [user.id, user.id, CourseMembershipRole.TEACHING_ASSISTANT],
    };
  }

  /** Steps in the scope whose runs the user may see. Uses table aliases st, a and c. */
  private stepsWhere(
    user: JwtPayload,
    scope: GradingRunsScopeQueryDto,
  ): SqlWhere {
    const access = this.accessWhere(user);
    const clauses = [access.sql];
    const params = [...access.params];
    const add = (sql: string, value: number) => {
      clauses.push(sql);
      params.push(value);
    };
    if (scope.mine) add('c."teacher_id" = ?', user.id);
    if (scope.courseId) add('c."id" = ?', scope.courseId);
    if (scope.assignmentId) add('a."id" = ?', scope.assignmentId);
    if (scope.stepId) add('st."id" = ?', scope.stepId);
    return { sql: clauses.join(' and '), params };
  }

  /**
   * Runs the user may see that match the scope and filters, by the run's own columns (table
   * alias r). Joining every run to its course would read the whole platform's history,
   * however few runs match.
   *
   * `isPaged` is for reading the newest few: Postgres would walk every run, newest first,
   * until it finds enough of them, which a teacher with few or old runs waits for. Given an
   * array, it looks their steps up in the index instead.
   */
  private runsWhere(
    user: JwtPayload,
    scope: GradingRunsScopeQueryDto,
    filters: GradingRunsFilterQueryDto = {},
    isPaged = false,
  ): SqlWhere {
    const clauses: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, ...values: unknown[]) => {
      clauses.push(sql);
      params.push(...values);
    };

    const isScoped =
      scope.mine || scope.courseId || scope.assignmentId || scope.stepId;
    if (isScoped || !hasRole(user, Role.PLATFORM_ADMIN)) {
      const steps = this.stepsWhere(user, scope);
      const ids = `(select st."id" ${STEP_JOINS} where ${steps.sql})`;
      add(
        isPaged ? `r."step_id" = any(array${ids})` : `r."step_id" in ${ids}`,
        ...steps.params,
      );
    }
    if (scope.includeStaff === false) {
      add(`r."submission_id" not in (${STAFF_SUBMISSION_IDS})`);
    }
    if (filters.status) add('r."status" = ?', filters.status);
    if (filters.trigger) add('r."trigger" = ?', filters.trigger);
    if (filters.from) add('r."queued_at" >= ?', filters.from);
    if (filters.to) add('r."queued_at" < ?', filters.to);
    if (filters.student) {
      const escaped = filters.student.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      add(
        `r."submission_id" in (
          select s."id" from "user" u
          join "solution" sol on sol."user_id" = u."id"
          join "submission" s on s."solution_id" = sol."id"
          where u."email" ilike ? or ${STUDENT_NAME} ilike ?)`,
        `%${escaped}%`,
        `%${escaped}%`,
      );
    }

    return { sql: clauses.join(' and ') || 'true', params };
  }

  private async toListItems(
    rows: ListRow[],
    now: Date,
  ): Promise<GradingRunListItemDto[]> {
    const positions = await queuePositions(
      this.em,
      'grading_run',
      rows
        .filter((row) => row.status === GradingStatusEnum.QUEUED)
        .map((row) => row.id),
    );
    return rows.map((row) =>
      this.toListItem(row, now, positions.get(row.id) ?? null),
    );
  }

  private toListItem(
    row: ListRow,
    now: Date,
    queuePosition: number | null,
  ): GradingRunListItemDto {
    const queuedAt = toDate(row.queued_at) ?? now;
    const startedAt = toDate(row.started_at);
    const finishedAt = toDate(row.finished_at);
    return {
      id: row.id,
      runNumber: row.run_number,
      trigger: row.trigger,
      status: row.status,
      queuedAt: queuedAt.toISOString(),
      startedAt: startedAt?.toISOString() ?? null,
      finishedAt: finishedAt?.toISOString() ?? null,
      queueWaitMs: msBetween(queuedAt, startedAt ?? finishedAt ?? now),
      queuePosition,
      durationMs: startedAt ? msBetween(startedAt, finishedAt ?? now) : null,
      finalScore: toNumber(row.final_score),
      exitCode: row.exit_code,
      timedOut: row.timed_out,
      phase: row.phase,
      errorReason: row.error_reason,
      graderChanged:
        row.grader_file_name !== null &&
        row.grader_file_name !== row.current_grader_file_name,
      isStaffSubmission: row.is_staff_submission,
      submissionId: row.submission_id,
      studentId: row.student_id,
      studentEmail: row.student_email,
      studentName: row.student_name,
      courseId: row.course_id,
      courseTitle: row.course_title,
      assignmentId: row.assignment_id,
      assignmentTitle: row.assignment_title,
      stepId: row.step_id,
      stepOrder: row.step_order,
      stepPoints: row.step_points,
    };
  }

  async list(
    user: JwtPayload,
    query: GradingRunsListQueryDto,
  ): Promise<GradingRunListResponseDto> {
    await this.requireStaff(user);
    const where = this.runsWhere(user, query, query, true);
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursorSql = query.cursor ? ' and r."id" < ?' : '';
    const params = [
      ...where.params,
      ...(query.cursor ? [query.cursor] : []),
      limit + 1,
    ];

    // The page is picked first, so only its rows are joined to what the table shows
    const rows = await this.em.execute<ListRow[]>(
      `select ${LIST_COLUMNS} ${RUN_JOINS}
      where r."id" in (
        select r."id" from "grading_run" r where ${where.sql}${cursorSql} order by r."id" desc limit ?
      ) order by r."id" desc`,
      params,
    );
    const now = new Date();
    const page = rows.slice(0, limit);
    return {
      items: await this.toListItems(page, now),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  async summary(
    user: JwtPayload,
    query: GradingRunsFilterQueryDto,
  ): Promise<GradingRunsSummaryDto> {
    await this.requireStaff(user);
    // Ignore the status filter: counts are per status already, and a failure rate
    // needs every run, not just the failed ones
    const where = this.runsWhere(user, query, { ...query, status: undefined });

    const [totals] = await this.em.execute<Record<string, unknown>[]>(
      `select
        count(*) filter (where r."status" = 'QUEUED')::int as "queued",
        count(*) filter (where r."status" = 'RUNNING')::int as "running",
        count(*) filter (where r."status" = 'GRADED')::int as "graded",
        count(*) filter (where r."status" = 'ERROR')::int as "error",
        count(*)::int as "total",
        percentile_cont(0.5) within group (order by (extract(epoch from (r."started_at" - r."queued_at")) * 1000)::float8)
          filter (where r."started_at" is not null) as "median_wait",
        percentile_cont(0.5) within group (order by (extract(epoch from (r."finished_at" - r."started_at")) * 1000)::float8)
          filter (where r."started_at" is not null and r."finished_at" is not null) as "median_duration"
      from "grading_run" r where ${where.sql}`,
      where.params,
    );

    const failing = await this.em.execute<Record<string, unknown>[]>(
      `select st."id" as "step_id", st."order" as "step_order", a."id" as "assignment_id", a."title" as "assignment_title",
        c."id" as "course_id", c."title" as "course_title",
        worst."total_runs", worst."failed_runs",
        (select mode() within group (order by r."error_reason") from "grading_run" r
          where r."step_id" = worst."step_id" and r."status" = 'ERROR' and ${where.sql}) as "top_error"
      from (
        select r."step_id", count(*)::int as "total_runs",
          count(*) filter (where r."status" = 'ERROR')::int as "failed_runs"
        from "grading_run" r where ${where.sql}
        group by r."step_id"
        having count(*) filter (where r."status" = 'ERROR') > 0
        order by (count(*) filter (where r."status" = 'ERROR'))::float8 / count(*) desc, "failed_runs" desc, r."step_id"
        limit 5
      ) worst
      join "step" st on st."id" = worst."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      order by worst."failed_runs"::float8 / worst."total_runs" desc, worst."failed_runs" desc, worst."step_id"`,
      [...where.params, ...where.params],
    );

    return {
      counts: {
        queued: Number(totals?.queued ?? 0),
        running: Number(totals?.running ?? 0),
        graded: Number(totals?.graded ?? 0),
        error: Number(totals?.error ?? 0),
        total: Number(totals?.total ?? 0),
      },
      medianQueueWaitMs: toNumber(totals?.median_wait),
      medianDurationMs: toNumber(totals?.median_duration),
      failingSteps: failing.map((row) => ({
        stepId: Number(row.step_id),
        stepOrder: Number(row.step_order),
        assignmentId: Number(row.assignment_id),
        assignmentTitle: String(row.assignment_title),
        courseId: Number(row.course_id),
        courseTitle: String(row.course_title),
        totalRuns: Number(row.total_runs),
        failedRuns: Number(row.failed_runs),
        topError: typeof row.top_error === 'string' ? row.top_error : null,
      })),
    };
  }

  /**
   * The latest run of each student's latest attempt, counted per assignment or step. Returns
   * the assignments or steps with the newest runs.
   */
  async groups(
    user: JwtPayload,
    query: GradingRunGroupsQueryDto,
  ): Promise<GradingRunGroupDto[]> {
    await this.requireStaff(user);
    const steps = this.stepsWhere(user, query);
    const staffSql =
      query.includeStaff === false
        ? ` and r."submission_id" not in (${STAFF_SUBMISSION_IDS})`
        : '';
    const byStep = query.by === GradingRunGroupByEnum.STEP;
    const groupId = byStep ? 'st."id"' : 'a."id"';
    const stepColumns = byStep
      ? '"step_id", "step_order"'
      : 'null::int as "step_id", null::int as "step_order"';
    // Each step's newest run comes straight from an index, so the groups to show are picked
    // first and only their runs are read, not every run the user can see
    const rows = await this.em.execute<Record<string, unknown>[]>(
      `with "shown" as materialized (
        select ${groupId} as "id", max(newest."id") as "newest_run_id"
        ${STEP_JOINS}
        cross join lateral (
          select r."id" from "grading_run" r where r."step_id" = st."id"${staffSql}
          order by r."id" desc limit 1
        ) newest
        where ${steps.sql}
        group by ${groupId} order by "newest_run_id" desc limit ?
      )
      select "course_id", "course_title", "assignment_id", "assignment_title", ${stepColumns},
        count(*)::int as "total",
        count(*) filter (where "status" in ('QUEUED', 'RUNNING'))::int as "active",
        count(*) filter (where "status" = 'ERROR')::int as "failed",
        max("started_at") filter (where "status" = 'RUNNING') as "running_since",
        max("finished_at") as "last_finished_at"
      from (
        select distinct on (sol."id") r."id", r."status", r."started_at", r."finished_at",
          c."id" as "course_id", c."title" as "course_title", a."id" as "assignment_id",
          a."title" as "assignment_title", st."id" as "step_id", st."order" as "step_order"
        from "shown"
        join "step" st on ${byStep ? 'st."id"' : 'st."assignment_id"'} = "shown"."id"
        join "assignment" a on a."id" = st."assignment_id"
        join "course" c on c."id" = a."course_id"
        join "grading_run" r on r."step_id" = st."id"
        join "submission" s on s."id" = r."submission_id"
        join "solution" sol on sol."id" = s."solution_id"
        where ${steps.sql}${staffSql}
        order by sol."id", s."id" desc, r."id" desc
      ) latest
      group by "course_id", "course_title", "assignment_id", "assignment_title"${byStep ? ', "step_id", "step_order"' : ''}
      order by max("id") desc`,
      [...steps.params, query.limit ?? DEFAULT_GROUPS, ...steps.params],
    );
    return rows.map((row) => {
      const total = Number(row.total);
      const active = Number(row.active);
      const failed = Number(row.failed);
      return {
        courseId: Number(row.course_id),
        courseTitle: String(row.course_title),
        assignmentId: Number(row.assignment_id),
        assignmentTitle: String(row.assignment_title),
        stepId: toNumber(row.step_id),
        stepOrder: toNumber(row.step_order),
        active,
        failed,
        graded: total - active - failed,
        total,
        runningSince: toDate(row.running_since)?.toISOString() ?? null,
        lastFinishedAt: toDate(row.last_finished_at)?.toISOString() ?? null,
      };
    });
  }

  async health(
    user: JwtPayload,
    scope: GradingRunsScopeQueryDto,
  ): Promise<GradingHealthDto> {
    await this.requireStaff(user);
    const where = this.runsWhere(user, scope);
    // Runs held back by a grading delay or the grader check aren't waiting on a worker yet
    const [row] = await this.em.execute<Record<string, unknown>[]>(
      `select
        count(*) filter (where r."status" = 'QUEUED')::int as "queued",
        count(*) filter (where r."status" = 'RUNNING')::int as "running",
        min(r."queued_at") filter (where r."status" = 'QUEUED') as "oldest_queued_at"
      from "grading_run" r where r."status" in ('QUEUED', 'RUNNING') and r."queued_at" <= ?
        and not exists (select 1 from "submission" h where h."id" = r."submission_id" and h."is_on_hold")
        and ${where.sql}`,
      [new Date(), ...where.params],
    );

    let workersOnline: number | null = null;
    try {
      workersOnline = (await this.gradingQueueService.queue.getWorkers())
        .length;
    } catch (err) {
      this.logger.error(
        'Could not read grading workers from Redis',
        stackOf(err),
      );
    }

    const oldest = row?.oldest_queued_at;
    return {
      workersOnline,
      queued: Number(row?.queued ?? 0),
      running: Number(row?.running ?? 0),
      oldestQueuedAt: toDate(oldest)?.toISOString() ?? null,
      serverTime: new Date().toISOString(),
    };
  }

  /** The list row for one run, if the user may see it. */
  private async findVisibleRun(
    user: JwtPayload,
    runId: number,
  ): Promise<ListRow> {
    await this.requireStaff(user);
    const where = this.accessWhere(user);
    const rows = await this.em.execute<ListRow[]>(
      `select ${LIST_COLUMNS} ${RUN_JOINS} where ${where.sql} and r."id" = ?`,
      [...where.params, runId],
    );
    if (!rows[0]) {
      throw new NotFoundException(`Grading run with id ${runId} not found`);
    }
    return rows[0];
  }

  async detail(user: JwtPayload, runId: number): Promise<GradingRunDetailDto> {
    const row = await this.findVisibleRun(user, runId);
    const run = await this.em.findOneOrFail(
      GradingRun,
      { id: runId },
      {
        populate: [
          'requestedBy',
          'submission.solution.step.submissionType',
          'submission.solution.step.gradingType',
        ],
      },
    );
    const submission = run.submission;
    const siblings = await this.em.find(
      GradingRun,
      { submission: submission.id },
      {
        fields: ['id', 'runNumber', 'trigger', 'status', 'queuedAt'],
        orderBy: { runNumber: 'desc' },
      },
    );

    const [item] = await this.toListItems([row], new Date());

    return {
      ...item,
      requestedByEmail: run.requestedBy?.email ?? null,
      requestedByName: run.requestedBy?.fullName ?? null,
      jobId: run.jobId ?? null,
      workerId: run.workerId ?? null,
      image: run.image ?? null,
      imageTag: run.imageTag ?? null,
      imageBuildId: run.imageBuild?.id ?? null,
      graderFileName: run.graderFileName ?? null,
      graderFileAvailable: run.graderFileName
        ? await fileExists(this.graderPath(run.graderFileName))
        : false,
      ...(await this.submissionContent(submission)),
      reportedScore: run.reportedScore ?? null,
      feedbackHtml: run.feedbackHtml ?? null,
      rawOutput: run.rawOutput ?? null,
      errorDetail: run.errorDetail ?? null,
      stdout: run.stdout ?? null,
      stdoutTruncated: run.stdoutTruncated,
      stderr: run.stderr ?? null,
      stderrTruncated: run.stderrTruncated,
      report: run.report ?? null,
      reportTruncated: run.reportTruncated,
      activityStatus: run.activityStatus,
      activityFileAvailable: run.activityFileName
        ? await fileExists(this.activityPath(run.activityFileName))
        : false,
      activityBytes: run.activityBytes ?? null,
      activitySummary: run.activitySummary ?? null,
      // TAs don't see grader configs
      isolated: run.isolated,
      configSnapshot:
        hasRole(user, Role.PLATFORM_ADMIN) || row.course_teacher_id === user.id
          ? (run.configSnapshot ?? null)
          : null,
      canRerun: !row.course_archived_at && canRerun(submission),
      submissionRuns: siblings.map((s) => ({
        id: s.id,
        runNumber: s.runNumber,
        trigger: s.trigger,
        status: s.status,
        queuedAt: s.queuedAt.toISOString(),
      })),
    };
  }

  /** The answer of a text step, or whether an uploaded file is still stored. Needs solution.step.submissionType. */
  private async submissionContent(submission: Submission) {
    const type = submission.solution.step.submissionType.type;
    const isText =
      type === SubmissionTypeEnum.PlainText ||
      type === SubmissionTypeEnum.RichText;
    return {
      submissionFileAvailable:
        isFileSubmissionType(type) && submission.content
          ? await fileExists(this.submissionPath(submission.content))
          : false,
      submissionText: isText
        ? (submission.content ?? '').slice(0, MAX_SUBMISSION_TEXT_CHARS)
        : null,
    };
  }

  /** The submission's columns, if the user may see its runs. */
  private async findVisibleSubmission(
    user: JwtPayload,
    submissionId: number,
  ): Promise<SubmissionRow> {
    await this.requireStaff(user);
    const where = this.accessWhere(user);
    const rows = await this.em.execute<SubmissionRow[]>(
      `select ${SUBMISSION_COLUMNS} ${SUBMISSION_JOINS} where ${where.sql} and s."id" = ?`,
      [...where.params, submissionId],
    );
    if (!rows[0]) {
      throw new NotFoundException(
        `Submission with id ${submissionId} not found`,
      );
    }
    return rows[0];
  }

  /** One submission with every run of it and the student's other attempts on the step. */
  async submissionDetail(
    user: JwtPayload,
    submissionId: number,
  ): Promise<SubmissionDetailDto> {
    const row = await this.findVisibleSubmission(user, submissionId);
    const submission = await this.em.findOneOrFail(
      Submission,
      { id: submissionId },
      {
        populate: [
          'gradedBy',
          'solution.step.submissionType',
          'solution.step.gradingType',
        ],
      },
    );
    const runRows = await this.em.execute<ListRow[]>(
      `select ${LIST_COLUMNS} ${RUN_JOINS} where s."id" = ? order by r."run_number" desc`,
      [submissionId],
    );
    const attempts = await this.em.find(
      Submission,
      { solution: submission.solution.id },
      {
        fields: ['id', 'status', 'grade', 'createdAt'],
        orderBy: { id: 'asc' },
      },
    );
    const now = new Date();
    const attemptDtos = attempts.map((a, i) => ({
      id: a.id,
      attemptNumber: i + 1,
      status: a.status,
      grade: a.grade ?? null,
      submittedAt: (a.createdAt ?? now).toISOString(),
    }));

    return {
      id: submission.id,
      attemptNumber:
        attemptDtos.find((a) => a.id === submission.id)?.attemptNumber ??
        attemptDtos.length,
      status: submission.status,
      grade: submission.grade ?? null,
      gradingError: submission.gradingError ?? null,
      submittedAt: (submission.createdAt ?? now).toISOString(),
      gradedByName: submission.gradedBy?.fullName ?? null,
      gradedByEmail: submission.gradedBy?.email ?? null,
      feedbackHtml: submission.feedback_html || null,
      isAutograded:
        submission.solution.step.gradingType.type === GradingTypeEnum.AUTOGRADE,
      submissionType: submission.solution.step.submissionType.type,
      ...(await this.submissionContent(submission)),
      canRerun: !row.course_archived_at && canRerun(submission),
      isStaffSubmission: row.is_staff_submission,
      studentId: row.student_id,
      studentEmail: row.student_email,
      studentName: row.student_name,
      courseId: row.course_id,
      courseTitle: row.course_title,
      assignmentId: row.assignment_id,
      assignmentTitle: row.assignment_title,
      stepId: row.step_id,
      stepOrder: row.step_order,
      stepPoints: row.step_points,
      runs: await this.toListItems(runRows, now),
      attempts: attemptDtos,
    };
  }

  // Stored names are server-generated; basename keeps a bad value from escaping the folder
  private submissionPath(fileName: string) {
    return path.join(getSubmissionsDir(), path.basename(fileName));
  }

  private graderPath(fileName: string) {
    return path.join(getGradingFilesDir(), path.basename(fileName));
  }

  private activityPath(fileName: string) {
    return path.join(getActivityLogsDir(), path.basename(fileName));
  }

  /** Path and download name of the run's gzipped activity log. */
  async activityFile(
    user: JwtPayload,
    runId: number,
  ): Promise<{ filePath: string; downloadName: string }> {
    await this.findVisibleRun(user, runId);
    const run = await this.em.findOneOrFail(GradingRun, { id: runId });
    if (!run.activityFileName) {
      throw new NotFoundException('This run has no activity log');
    }
    const filePath = this.activityPath(run.activityFileName);
    if (!(await fileExists(filePath))) {
      throw new NotFoundException('The activity log is no longer stored');
    }
    return { filePath, downloadName: `activity-run-${run.id}.log.gz` };
  }

  /** Path and download name of the zip the student submitted for this run. */
  async submissionFile(
    user: JwtPayload,
    runId: number,
  ): Promise<{ filePath: string; downloadName: string; mimeType: string }> {
    const row = await this.findVisibleRun(user, runId);
    return this.uploadedFile(row.submission_id, row.student_email);
  }

  /** Path, download name and type of a submission's uploaded file. */
  async submissionUploadFile(
    user: JwtPayload,
    submissionId: number,
  ): Promise<{ filePath: string; downloadName: string; mimeType: string }> {
    const row = await this.findVisibleSubmission(user, submissionId);
    return this.uploadedFile(row.id, row.student_email);
  }

  private async uploadedFile(
    submissionId: number,
    studentEmail: string,
  ): Promise<{ filePath: string; downloadName: string; mimeType: string }> {
    const submission = await this.em.findOneOrFail(
      Submission,
      { id: submissionId },
      { populate: ['solution.step.submissionType'] },
    );
    const type = submission.solution.step.submissionType.type;
    if (!isFileSubmissionType(type) || !submission.content) {
      throw new NotFoundException('This submission has no uploaded file');
    }
    const filePath = this.submissionPath(submission.content);
    if (!(await fileExists(filePath))) {
      throw new NotFoundException('The uploaded file is no longer stored');
    }
    const handle = studentEmail.split('@')[0].replace(/[^\w.-]/g, '_');
    const prefix = `submission-${submissionId}-${handle}`;
    return {
      filePath,
      downloadName:
        type === SubmissionTypeEnum.File
          ? `${prefix}-${originalSubmissionFileName(submission.content)}`
          : `${prefix}.zip`,
      mimeType:
        type === SubmissionTypeEnum.File
          ? submissionFileMimeType(submission.content)
          : 'application/zip',
    };
  }

  /** Path and download name of the grading file this run used. */
  async graderFile(
    user: JwtPayload,
    runId: number,
  ): Promise<{ filePath: string; downloadName: string }> {
    const row = await this.findVisibleRun(user, runId);
    if (!row.grader_file_name) {
      throw new NotFoundException('This run did not record its grading file');
    }
    const filePath = this.graderPath(row.grader_file_name);
    if (!(await fileExists(filePath))) {
      throw new NotFoundException(
        'This grading file has been replaced and is no longer stored',
      );
    }
    return {
      filePath,
      downloadName: `grader-step-${row.step_id}-${path.basename(row.grader_file_name)}`,
    };
  }

  /** Grade a run's submission again as a new run, e.g. after changing the grader. */
  async rerunRun(
    user: JwtPayload,
    runId: number,
  ): Promise<RerunRunResponseDto> {
    const row = await this.findVisibleRun(user, runId);
    const submission = await this.em.findOneOrFail(Submission, {
      id: row.submission_id,
    });
    const run = await this.submissionsService.requeueSubmission(
      submission,
      user,
    );
    return { runId: run.id };
  }

  /**
   * Queue each student's latest submission on a step for grading again, e.g. after
   * fixing the grader, so everyone's score reflects it. Older attempts are left alone.
   */
  async rerunLatest(
    user: JwtPayload,
    stepId: number,
  ): Promise<RerunLatestResponseDto> {
    await this.requireStaff(user);
    const access = this.accessWhere(user);
    const visible = await this.em.execute<
      { id: number; archived_at: Date | string | null }[]
    >(
      `select st."id", c."archived_at" from "step" st
        join "assignment" a on a."id" = st."assignment_id"
        join "course" c on c."id" = a."course_id"
        where st."id" = ? and ${access.sql}`,
      [stepId, ...access.params],
    );
    if (!visible[0]) {
      throw new NotFoundException(`Step with id ${stepId} not found`);
    }
    assertCourseNotArchived({ archivedAt: visible[0].archived_at });

    // Whatever its status: a latest submission still being graded is reported as
    // skipped rather than silently passed over
    const latest = await this.em.execute<{ id: number }[]>(
      `select distinct on (s."solution_id") s."id"
        from "submission" s
        join "solution" sol on sol."id" = s."solution_id"
        where sol."step_id" = ?
        order by s."solution_id", s."id" desc`,
      [stepId],
    );
    const submissions =
      latest.length === 0
        ? []
        : await this.em.find(
            Submission,
            { id: { $in: latest.map((row) => row.id) } },
            { orderBy: { id: 'asc' } },
          );
    return this.submissionsService.requeueSubmissions(submissions, user);
  }
}
