import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import type { Assignment } from '../assignments/entities/assignment.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { AssignmentGradeOverride } from '../grade-overrides/entities/assignment-grade-override.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Step } from '../steps/entities/step.entity';
import { AssignmentDueDateOverride } from '../student-overrides/entities/assignment-due-date-override.entity';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  GradingStatusEnum,
  IN_PROGRESS_GRADING_STATUSES,
} from '../submissions/enums/gradingStatus.enum';
import { byName } from '../users/entities/user.entity';
import type { AnalyticsStudent, AssignmentWork } from './assignmentAnalytics';
import type { ErrorReasonDto } from './dto/analytics.dto';
import type { FeedbackRow } from './feedbackThemes';
import type {
  ActivityRow,
  AnalyticsStep,
  AttemptRow,
  SolutionRow,
} from './studentWork';

/** Feedback can be long, and the reasons come first. */
const FEEDBACK_CHARS = 6000;
/** Enough for every attempt of a big class; more would only repeat the same lines. */
const MAX_FEEDBACK_ROWS = 2000;
const MAX_ERROR_REASONS = 10;

/** A sitting ends after this long without activity. */
const VISIT_GAP_MINUTES = 30;
/** How much later than its own seconds a heartbeat may arrive. */
const HEARTBEAT_SLACK_SECONDS = 5;

const milliseconds = (column: string) =>
  `(extract(epoch from ${column}) * 1000)::float8`;

/**
 * Reads what the analytics are worked out from. It selects only small columns: answers and
 * feedback would be most of the data, and a class makes thousands of attempts.
 */
@Injectable()
export class AnalyticsDataService {
  constructor(private readonly em: EntityManager) {}

  async studentsOf(courseId: number): Promise<AnalyticsStudent[]> {
    const memberships = await this.em.fork().find(
      CourseMembership,
      { course: courseId, role: CourseMembershipRole.STUDENT },
      {
        populate: ['user'],
        fields: ['user.firstName', 'user.lastName', 'user.email'],
        orderBy: byName().map((key) => ({ user: key })),
      },
    );
    return memberships.map(({ user }) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
    }));
  }

  /** The assignment's published steps and what these students did on them. */
  async workOn(
    assignment: Assignment,
    students: AnalyticsStudent[],
  ): Promise<AssignmentWork> {
    const steps = await this.stepsOf(assignment.id);
    const stepIds = steps.map((s) => s.id);
    const studentIds = students.map((s) => s.id);
    const dueAt = assignment.due_date?.getTime() ?? null;
    if (stepIds.length === 0 || studentIds.length === 0) {
      return {
        steps,
        students,
        attempts: [],
        solutions: [],
        activity: [],
        overrides: new Map(),
        ownDueDates: new Map(),
        dueAt,
      };
    }
    const [attempts, solutions, activity, overrides, dueDates] =
      await Promise.all([
        this.attempts(stepIds, studentIds),
        this.solutions(stepIds, studentIds),
        this.activity(stepIds, studentIds),
        this.em.fork().find(AssignmentGradeOverride, {
          assignment: assignment.id,
          user: { $in: studentIds },
        }),
        this.em.fork().find(AssignmentDueDateOverride, {
          assignment: assignment.id,
          user: { $in: studentIds },
        }),
      ]);
    return {
      steps,
      students,
      attempts,
      solutions,
      activity,
      overrides: new Map(overrides.map((o) => [o.user.id, o.grade])),
      ownDueDates: new Map(
        dueDates.map((o) => [o.user.id, o.dueDate.getTime()]),
      ),
      dueAt,
    };
  }

  private async stepsOf(assignmentId: number): Promise<AnalyticsStep[]> {
    const steps = await this.em.fork().find(
      Step,
      { assignment: assignmentId, isDraft: false },
      {
        orderBy: { order: 'asc', id: 'asc' },
        populate: ['gradingType', 'submissionType'],
        exclude: ['step_html', 'step_rich_text', 'gradingNotes'],
      },
    );
    return steps.map((step) => ({
      id: step.id,
      order: step.order,
      title: step.title,
      points: step.points ?? 0,
      max_attempts: step.max_attempts,
      min_score: step.min_score,
      unlockedAttempts: step.unlockedAttempts,
      completionCriterion: step.completionCriterion,
      gradePolicy: step.gradePolicy,
      takesSubmission:
        step.gradingType.type !== GradingTypeEnum.NONE &&
        step.submissionType.type !== SubmissionTypeEnum.None,
      isAutograded: step.gradingType.type === GradingTypeEnum.AUTOGRADE,
    }));
  }

  private async attempts(
    stepIds: number[],
    studentIds: number[],
  ): Promise<AttemptRow[]> {
    type Row = Omit<AttemptRow, 'isError' | 'isWaiting'> & {
      status: GradingStatusEnum;
    };
    const rows = await this.em.execute<Row[]>(
      `select s.id, so.user_id as "userId", so.step_id as "stepId", s.grade, s.status,
              ${milliseconds('s.created_at')} as "at",
              ${milliseconds('s.grading_finished_at')} as "gradedAt"
         from submission s join solution so on so.id = s.solution_id
        where so.step_id in (?) and so.user_id in (?)`,
      [stepIds, studentIds],
    );
    return rows.map(({ status, ...row }) => ({
      ...row,
      isError: status === GradingStatusEnum.ERROR,
      isWaiting: IN_PROGRESS_GRADING_STATUSES.includes(status),
    }));
  }

  private solutions(
    stepIds: number[],
    studentIds: number[],
  ): Promise<SolutionRow[]> {
    return this.em.execute<SolutionRow[]>(
      `select user_id as "userId", step_id as "stepId", is_complete as "isComplete",
              grade_override as "gradeOverride",
              coalesce(extra_attempts, 0) as "extraAttempts",
              ${milliseconds('completed_at')} as "completedAt"
         from solution where step_id in (?) and user_id in (?)`,
      [stepIds, studentIds],
    );
  }

  private activity(
    stepIds: number[],
    studentIds: number[],
  ): Promise<ActivityRow[]> {
    return this.em.execute<ActivityRow[]>(
      `select user_id as "userId", step_id as "stepId",
              active_seconds as "activeSeconds", review_seconds as "reviewSeconds",
              ${milliseconds('first_opened_at')} as "firstOpenedAt",
              ${milliseconds('last_active_at')} as "lastActiveAt"
         from step_activity where step_id in (?) and user_id in (?)`,
      [stepIds, studentIds],
    );
  }

  /** The feedback on a step's newest graded attempts. */
  feedbackOn(stepId: number, studentIds: number[]): Promise<FeedbackRow[]> {
    if (studentIds.length === 0) return Promise.resolve([]);
    return this.em.execute<FeedbackRow[]>(
      `select so.user_id as "userId", ${milliseconds('s.created_at')} as "at",
              s.grade >= st.points as "isFullScore",
              left(s.feedback_html, ?) as "html"
         from submission s
         join solution so on so.id = s.solution_id
         join step st on st.id = so.step_id
        where so.step_id = ? and so.user_id in (?) and s.grade is not null
        order by s.created_at desc limit ?`,
      [FEEDBACK_CHARS, stepId, studentIds, MAX_FEEDBACK_ROWS],
    );
  }

  /** Why grading failed on a step, for attempts whose newest run failed. */
  errorsOn(stepId: number, studentIds: number[]): Promise<ErrorReasonDto[]> {
    if (studentIds.length === 0) return Promise.resolve([]);
    return this.em.execute<ErrorReasonDto[]>(
      `select coalesce(nullif(s.grading_error, ''), 'Unknown error') as "reason",
              count(*)::int as "attempts", count(distinct so.user_id)::int as "students"
         from submission s join solution so on so.id = s.solution_id
        where so.step_id = ? and so.user_id in (?) and s.status = ?
        group by 1 order by 2 desc, 1 limit ?`,
      [stepId, studentIds, GradingStatusEnum.ERROR, MAX_ERROR_REASONS],
    );
  }

  /**
   * Adds active time to a student's total for a step. One statement that also checks the
   * student may work on it, because every student with a lab open sends this each minute.
   * Anyone else's call (a teacher trying the step, an archived course) changes nothing.
   *
   * The time added is never more than what passed since the last call, so two tabs or a
   * repeated request can't count the same minute twice.
   */
  async recordActivity(
    userId: number,
    stepId: number,
    seconds: number,
  ): Promise<void> {
    await this.em.execute(
      `insert into step_activity as seen
              (user_id, step_id, active_seconds, review_seconds, visits, first_opened_at, last_active_at)
       select ?::int, st.id,
              case when coalesce(so.is_complete, false) then 0 else ?::int end,
              case when coalesce(so.is_complete, false) then ?::int else 0 end,
              1, now() - make_interval(secs => ?::int), now()
         from step st
         join assignment a on a.id = st.assignment_id
         join course c on c.id = a.course_id
         join course_membership m on m.course_id = c.id and m.user_id = ? and m.role = ?
         left join solution so on so.step_id = st.id and so.user_id = m.user_id
        where st.id = ? and not st.is_draft and a.visable_to_students
          and (a.open_date is null or a.open_date <= now()) and c.archived_at is null
       on conflict (user_id, step_id) do update set
              active_seconds = seen.active_seconds + least(excluded.active_seconds,
                extract(epoch from now() - seen.last_active_at)::int + ?),
              review_seconds = seen.review_seconds + least(excluded.review_seconds,
                extract(epoch from now() - seen.last_active_at)::int + ?),
              visits = seen.visits +
                case when now() - seen.last_active_at > make_interval(mins => ?) then 1 else 0 end,
              last_active_at = now()`,
      [
        userId,
        seconds,
        seconds,
        seconds,
        userId,
        CourseMembershipRole.STUDENT,
        stepId,
        HEARTBEAT_SLACK_SECONDS,
        HEARTBEAT_SLACK_SECONDS,
        VISIT_GAP_MINUTES,
      ],
    );
  }
}
