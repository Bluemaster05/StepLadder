import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { queuePositions } from '../common/functions/queuePositions';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { fullNameSql } from '../users/entities/user.entity';
import { LiveGradingDto } from './dto/live-grading.dto';

/** How long a graded or failed submission stays in the live view. */
const DONE_VISIBLE_MS = 5 * 60_000;

type Timestamp = Date | string;

const iso = (value: Timestamp) => new Date(value).toISOString();
const isoOrNull = (value: Timestamp | null) => (value ? iso(value) : null);

const COLUMNS = `
  u."id" as "student_id", u."email" as "student_email", ${fullNameSql('u')} as "student_name",
  st."id" as "step_id", st."order" as "step_order", st."title" as "step_title",
  s."id" as "submission_id", s."status", s."created_at", s."grading_queued_at"`;

// The assignment's steps with the work of students, leaving out what staff tried
const STUDENT_WORK = `
  from "step" st
  join "assignment" a on a."id" = st."assignment_id"
  join "solution" sol on sol."step_id" = st."id"
  join "course_membership" m on m."course_id" = a."course_id" and m."user_id" = sol."user_id"
    and m."role" = '${CourseMembershipRole.STUDENT}'
  join "user" u on u."id" = sol."user_id"`;

interface Row {
  student_id: number;
  student_email: string;
  student_name: string;
  step_id: number;
  step_order: number;
  step_title: string | null;
  submission_id: number;
  status: GradingStatusEnum;
  created_at: Timestamp;
  grading_queued_at: Timestamp | null;
}

interface SubmissionRow extends Row {
  step_points: number;
  grading_started_at: Timestamp | null;
  grading_finished_at: Timestamp | null;
  grade: number | null;
  grading_error: string | null;
  run_id: number | null;
  is_on_hold: boolean;
}

interface CooldownRow extends Row {
  ends_at: Timestamp;
}

function studentStep(row: Row) {
  return {
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    stepId: row.step_id,
    stepOrder: row.step_order,
    stepTitle: row.step_title,
    submissionId: row.submission_id,
    status: row.status,
    submittedAt: iso(row.created_at),
    queuedAt: isoOrNull(row.grading_queued_at),
  };
}

/**
 * What the autograder is doing with an assignment's submissions, and who is waiting to
 * submit again. The controller's guard has already checked that the user is course staff.
 *
 * Neither list is paged: a student has at most one of each per step.
 */
@Injectable()
export class LiveGradingService {
  constructor(private readonly em: EntityManager) {}

  async forAssignment(assignmentId: number): Promise<LiveGradingDto> {
    const now = new Date();
    const [submissions, cooldowns] = await Promise.all([
      this.submissions(assignmentId, now),
      this.cooldowns(assignmentId, now),
    ]);
    const positions = await queuePositions(
      this.em,
      'grading_run',
      submissions
        .filter((row) => row.status === GradingStatusEnum.QUEUED)
        .map((row) => row.submission_id),
      'submission_id',
    );
    return {
      serverTime: now.toISOString(),
      submissions: submissions.map((row) => ({
        ...studentStep(row),
        stepPoints: row.step_points,
        startedAt: isoOrNull(row.grading_started_at),
        finishedAt: isoOrNull(row.grading_finished_at),
        queuePosition: positions.get(row.submission_id) ?? null,
        isOnHold: row.is_on_hold,
        grade: row.grade,
        errorReason: row.grading_error,
        runId: row.run_id,
      })),
      cooldowns: cooldowns.map((row) => ({
        ...studentStep(row),
        endsAt: iso(row.ends_at),
      })),
    };
  }

  private submissions(
    assignmentId: number,
    now: Date,
  ): Promise<SubmissionRow[]> {
    return this.em.execute<SubmissionRow[]>(
      `select ${COLUMNS}, st."points" as "step_points", s."grade", s."grading_error", s."is_on_hold",
        s."grading_started_at", s."grading_finished_at",
        (select r."id" from "grading_run" r where r."submission_id" = s."id"
          order by r."run_number" desc limit 1) as "run_id"
      ${STUDENT_WORK}
      join "submission" s on s."solution_id" = sol."id"
      where st."assignment_id" = ? and (
        s."status" in ('${GradingStatusEnum.QUEUED}', '${GradingStatusEnum.RUNNING}')
        or (s."status" in ('${GradingStatusEnum.GRADED}', '${GradingStatusEnum.ERROR}')
          and s."grading_queued_at" is not null and s."grading_finished_at" > ?)
      )
      order by s."id"`,
      [assignmentId, new Date(now.getTime() - DONE_VISIBLE_MS)],
    );
  }

  // The same rule as cooldownEndsAt, for every student at once. Someone out of attempts
  // isn't waiting for the next one
  private cooldowns(assignmentId: number, now: Date): Promise<CooldownRow[]> {
    return this.em.execute<CooldownRow[]>(
      `select * from (
        select ${COLUMNS},
          s."created_at" + st."resubmit_cooldown_minutes" * interval '1 minute' as "ends_at"
        ${STUDENT_WORK}
        cross join lateral (
          select "id", "status", "created_at", "grading_queued_at" from "submission"
          where "solution_id" = sol."id" order by "created_at" desc, "id" desc limit 1
        ) s
        where st."assignment_id" = ? and st."resubmit_cooldown_minutes" is not null
          and (sol."cooldown_reset_at" is null or sol."cooldown_reset_at" < s."created_at")
          and (st."max_attempts" is null
            or sol."attempts" < st."max_attempts" + greatest(coalesce(sol."extra_attempts", 0), 0))
      ) waiting where "ends_at" > ? order by "ends_at", "submission_id"`,
      [assignmentId, now],
    );
  }
}
