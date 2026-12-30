import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { promises as fs } from 'fs';
import path from 'path';
import {
  vi,
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  type MockInstance,
} from 'vitest';
import { GradingRunsService } from './grading-runs.service';
import { GradingRun } from './entities/grading-run.entity';
import { GradingRunTriggerEnum } from './enums/gradingRunTrigger.enum';
import { GradingRunGroupByEnum } from './dto/grading-runs-query.dto';
import { GradingRunPhaseEnum } from './enums/gradingRunPhase.enum';
import { Submission } from '../submissions/entities/submission.entity';
import { SubmissionsService } from '../submissions/submissions.service';
import { GradingQueueService } from '../submissions/grading-queue.service';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { ActivityStatusEnum } from '../submissions/activityLog';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  getGradingFilesDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';

/** A raw row as the list query returns it; tests override the columns they care about. */
const makeRow = (overrides: Record<string, unknown> = {}) => ({
  id: 10,
  run_number: 1,
  trigger: GradingRunTriggerEnum.SUBMISSION,
  status: GradingStatusEnum.GRADED,
  queued_at: '2026-09-30T12:00:00.000Z',
  started_at: '2026-09-30T12:00:02.000Z',
  finished_at: '2026-09-30T12:00:07.000Z',
  final_score: 8,
  exit_code: 0,
  timed_out: false,
  phase: null,
  error_reason: null,
  grader_file_name: 'grader-v1.zip',
  current_grader_file_name: 'grader-v1.zip',
  submission_id: 30,
  student_id: 7,
  student_email: 'jane.doe+cs@test.local',
  course_id: 1,
  course_title: 'CS',
  course_teacher_id: 5,
  assignment_id: 2,
  assignment_title: 'HW1',
  step_id: 3,
  step_order: 1,
  step_points: 10,
  is_staff_submission: false,
  ...overrides,
});

describe('GradingRunsService', () => {
  const teacher: JwtPayload = {
    id: 5,
    email: 'teacher@test.local',
    roles: [Role.TEACHER],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'admin@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };
  // TAs are students platform-wide with a TA membership in some course
  const ta: JwtPayload = {
    id: 8,
    email: 'ta@test.local',
    roles: [Role.STUDENT],
  };
  const now = new Date('2026-09-30T12:01:00.000Z');

  let em: ReturnType<typeof createMockEntityManager> & {
    execute: ReturnType<typeof vi.fn>;
  };
  let getWorkers: ReturnType<typeof vi.fn>;
  let requeueSubmission: ReturnType<typeof vi.fn>;
  let requeueSubmissions: ReturnType<typeof vi.fn>;
  let access: MockInstance<typeof fs.access>;
  let service: GradingRunsService;

  /** The SQL and params of the nth execute() call. */
  const executed = (n: number) => {
    const [sql, params] = em.execute.mock.calls[n] as [string, unknown[]];
    return { sql, params };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    access = vi.spyOn(fs, 'access').mockResolvedValue(undefined);

    em = Object.assign(createMockEntityManager(), {
      execute: vi.fn().mockResolvedValue([]),
    });
    getWorkers = vi.fn().mockResolvedValue([{}, {}]);
    requeueSubmission = vi.fn().mockResolvedValue({ id: 77 });
    requeueSubmissions = vi
      .fn()
      .mockResolvedValue({ requeued: 0, skipped: [] });
    service = new GradingRunsService(
      asEntityManager(em),
      stub<SubmissionsService>({ requeueSubmission, requeueSubmissions }),
      stub<GradingQueueService>({
        queue: stub<GradingQueueService['queue']>({ getWorkers }),
      }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('staff check', () => {
    it('forbids a student who TAs nothing', async () => {
      em.execute.mockResolvedValueOnce([{ n: 0 }]);
      await expect(service.list(ta, {})).rejects.toThrow(ForbiddenException);
      expect(executed(0).params).toEqual([
        ta.id,
        CourseMembershipRole.TEACHING_ASSISTANT,
      ]);
    });

    it('forbids when the count query returns no row', async () => {
      em.execute.mockResolvedValueOnce([]);
      await expect(service.health(ta, {})).rejects.toThrow(ForbiddenException);
      expect(getWorkers).not.toHaveBeenCalled();
    });

    it('lets a TA through, scoped to courses they teach or TA', async () => {
      em.execute.mockResolvedValueOnce([{ n: 2 }]).mockResolvedValueOnce([]);
      await service.list(ta, {});
      const { sql, params } = executed(1);
      expect(sql).toContain('c."teacher_id" = ? or exists');
      expect(params).toEqual([
        ta.id,
        ta.id,
        CourseMembershipRole.TEACHING_ASSISTANT,
        51,
      ]);
    });

    it('skips the check for teachers and admins, and admins see every course', async () => {
      await service.list(admin, {});
      expect(em.execute).toHaveBeenCalledTimes(1);
      const { sql, params } = executed(0);
      expect(sql).toContain('where true order by');
      expect(params).toEqual([51]);
    });
  });

  describe('filters', () => {
    it('adds every scope and filter clause with its param, in order', async () => {
      const from = new Date('2026-09-01T00:00:00.000Z');
      const to = new Date('2026-10-01T00:00:00.000Z');
      await service.list(admin, {
        courseId: 1,
        assignmentId: 2,
        stepId: 3,
        includeStaff: false,
        status: GradingStatusEnum.ERROR,
        trigger: GradingRunTriggerEnum.REGRADE,
        from,
        to,
        student: 'jane',
      });

      const { sql, params } = executed(0);
      expect(sql).toContain(
        'where true and c."id" = ? and a."id" = ? and st."id" = ?)) and r."submission_id" not in (',
      );
      expect(sql).toContain(
        'and r."status" = ? and r."trigger" = ? and r."queued_at" >= ? and r."queued_at" < ? and r."submission_id" in (',
      );
      expect(sql).toContain(
        `where u."email" ilike ? or trim(u."first_name" || ' ' || u."last_name") ilike ?)`,
      );
      expect(params).toEqual([
        1,
        2,
        3,
        GradingStatusEnum.ERROR,
        GradingRunTriggerEnum.REGRADE,
        from,
        to,
        '%jane%',
        '%jane%',
        51,
      ]);
    });

    it('keeps an admin who also teaches to their own courses when asked', async () => {
      const mine = {
        sql: expect.stringContaining('where true and c."teacher_id" = ?'),
        params: expect.arrayContaining([admin.id]),
      };
      await service.list(admin, { mine: true });
      await service.health(admin, { mine: true });
      await service.groups(admin, {
        mine: true,
        by: GradingRunGroupByEnum.ASSIGNMENT,
      });
      expect([0, 1, 2].map(executed)).toEqual([mine, mine, mine]);
    });

    it('escapes LIKE wildcards and backslashes in the student search', async () => {
      await service.list(admin, { student: 'a\\b%c_d' });
      expect(executed(0).params[0]).toBe('%a\\\\b\\%c\\_d%');
    });

    it('only excludes staff submissions when includeStaff is explicitly false', async () => {
      await service.list(admin, { includeStaff: true });
      expect(executed(0).sql).not.toContain('"submission_id" not in');
    });
  });

  describe('list', () => {
    it('pages by id with a cursor and reports the next cursor', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({ id: 9 }),
        makeRow({ id: 8 }),
        makeRow({ id: 7 }),
      ]);
      const result = await service.list(teacher, { cursor: 10, limit: 2 });

      const { sql, params } = executed(0);
      expect(sql).toContain(' and r."id" < ? order by r."id" desc limit ?');
      expect(params.slice(-2)).toEqual([10, 3]);
      expect(result.items.map((i) => i.id)).toEqual([9, 8]);
      expect(result.nextCursor).toBe(8);
    });

    it('has no next cursor on the last page', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      const result = await service.list(teacher, { limit: 2 });
      expect(executed(0).sql).not.toContain('r."id" < ?');
      expect(result.nextCursor).toBeNull();
    });

    it('maps a finished run, accepting Date or string timestamps', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({ queued_at: new Date('2026-09-30T12:00:00.000Z') }),
      ]);
      const [item] = (await service.list(teacher, {})).items;
      expect(item).toEqual({
        id: 10,
        runNumber: 1,
        trigger: GradingRunTriggerEnum.SUBMISSION,
        status: GradingStatusEnum.GRADED,
        queuedAt: '2026-09-30T12:00:00.000Z',
        startedAt: '2026-09-30T12:00:02.000Z',
        finishedAt: '2026-09-30T12:00:07.000Z',
        queueWaitMs: 2000,
        queuePosition: null,
        durationMs: 5000,
        finalScore: 8,
        exitCode: 0,
        timedOut: false,
        phase: null,
        errorReason: null,
        graderChanged: false,
        isStaffSubmission: false,
        submissionId: 30,
        studentId: 7,
        studentEmail: 'jane.doe+cs@test.local',
        courseId: 1,
        courseTitle: 'CS',
        assignmentId: 2,
        assignmentTitle: 'HW1',
        stepId: 3,
        stepOrder: 1,
        stepPoints: 10,
      });
    });

    it('measures a still-queued run up to now', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({
          status: GradingStatusEnum.QUEUED,
          started_at: null,
          finished_at: null,
          final_score: null,
        }),
      ]);
      const [item] = (await service.list(teacher, {})).items;
      expect(item).toMatchObject({
        startedAt: null,
        finishedAt: null,
        queueWaitMs: 60_000,
        durationMs: null,
        finalScore: null,
      });
    });

    it('gives queued runs their place in the queue', async () => {
      em.execute
        .mockResolvedValueOnce([
          makeRow({ id: 3, status: GradingStatusEnum.QUEUED }),
          makeRow({ id: 2, status: GradingStatusEnum.RUNNING }),
        ])
        .mockResolvedValueOnce([{ key: 3, position: 4 }]);
      const items = (await service.list(teacher, {})).items;
      expect(executed(1).params).toEqual([expect.any(Date), 3]);
      expect(items.map((i) => i.queuePosition)).toEqual([4, null]);
    });

    it('measures a running run up to now', async () => {
      em.execute.mockResolvedValueOnce([makeRow({ finished_at: null })]);
      const [item] = (await service.list(teacher, {})).items;
      expect(item.durationMs).toBe(58_000);
    });

    it('uses the finish time as the wait for a run that failed before starting', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({
          started_at: null,
          finished_at: '2026-09-30T12:00:01.000Z',
          phase: GradingRunPhaseEnum.PREPARE,
          error_reason: 'Bad zip',
        }),
      ]);
      const [item] = (await service.list(teacher, {})).items;
      expect(item).toMatchObject({
        queueWaitMs: 1000,
        durationMs: null,
        phase: GradingRunPhaseEnum.PREPARE,
        errorReason: 'Bad zip',
      });
    });

    it('treats unparseable or non-date timestamps as missing, and clamps negative spans', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({
          queued_at: 'not a date',
          started_at: 12345,
          finished_at: '2026-09-30T11:00:00.000Z',
        }),
      ]);
      const [item] = (await service.list(teacher, {})).items;
      // queued_at falls back to now; the finish time is before it
      expect(item.queuedAt).toBe(now.toISOString());
      expect(item.startedAt).toBeNull();
      expect(item.queueWaitMs).toBe(0);
    });

    it('parses numeric strings from the driver and drops non-numbers', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({ id: 2, final_score: '7.5' }),
        makeRow({ id: 1, final_score: 'abc' }),
      ]);
      const items = (await service.list(teacher, {})).items;
      expect(items.map((i) => i.finalScore)).toEqual([7.5, null]);
    });

    it('flags a run whose grader has since been replaced, but not one with no recorded grader', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({ id: 2, current_grader_file_name: 'grader-v2.zip' }),
        makeRow({ id: 1, grader_file_name: null }),
      ]);
      const items = (await service.list(teacher, {})).items;
      expect(items.map((i) => i.graderChanged)).toEqual([true, false]);
    });
  });

  describe('summary', () => {
    it('ignores the status filter and maps counts, medians and failing steps', async () => {
      em.execute
        .mockResolvedValueOnce([
          {
            queued: 1,
            running: '2',
            graded: 3,
            error: 4,
            total: 10,
            median_wait: '1500.5',
            median_duration: null,
          },
        ])
        .mockResolvedValueOnce([
          {
            step_id: '3',
            step_order: '1',
            assignment_id: '2',
            assignment_title: 'HW1',
            course_id: '1',
            course_title: 'CS',
            total_runs: '5',
            failed_runs: '4',
            top_error: 'Timed out',
          },
          {
            step_id: 4,
            step_order: 2,
            assignment_id: 2,
            assignment_title: 'HW1',
            course_id: 1,
            course_title: 'CS',
            total_runs: 1,
            failed_runs: 1,
            top_error: null,
          },
        ]);

      const result = await service.summary(admin, {
        status: GradingStatusEnum.ERROR,
        courseId: 1,
      });

      expect(executed(0).sql).not.toContain('r."status" = ?');
      expect(executed(0).params).toEqual([1]);
      // The filters pick the worst steps, then those steps' most common error
      expect(executed(1).params).toEqual([1, 1]);
      expect(result).toEqual({
        counts: { queued: 1, running: 2, graded: 3, error: 4, total: 10 },
        medianQueueWaitMs: 1500.5,
        medianDurationMs: null,
        failingSteps: [
          {
            stepId: 3,
            stepOrder: 1,
            assignmentId: 2,
            assignmentTitle: 'HW1',
            courseId: 1,
            courseTitle: 'CS',
            totalRuns: 5,
            failedRuns: 4,
            topError: 'Timed out',
          },
          expect.objectContaining({ stepId: 4, topError: null }),
        ],
      });
    });

    it('reports zeros when the totals query returns no row', async () => {
      const result = await service.summary(teacher, {});
      expect(result).toEqual({
        counts: { queued: 0, running: 0, graded: 0, error: 0, total: 0 },
        medianQueueWaitMs: null,
        medianDurationMs: null,
        failingSteps: [],
      });
    });
  });

  describe('health', () => {
    it('reports queue counts, the oldest queued run and online workers', async () => {
      em.execute.mockResolvedValueOnce([
        {
          queued: 2,
          running: 1,
          oldest_queued_at: '2026-09-30T11:59:00.000Z',
        },
      ]);
      await expect(service.health(teacher, { stepId: 3 })).resolves.toEqual({
        workersOnline: 2,
        queued: 2,
        running: 1,
        oldestQueuedAt: '2026-09-30T11:59:00.000Z',
        serverTime: now.toISOString(),
      });
      expect(executed(0).params.at(-1)).toBe(3);
    });

    it('still answers when Redis is unreachable, with workers unknown', async () => {
      const err = new Error('ECONNREFUSED');
      const logError = vi.spyOn(Logger.prototype, 'error');
      getWorkers.mockRejectedValue(err);
      const result = await service.health(teacher, {});
      expect(result).toMatchObject({
        workersOnline: null,
        queued: 0,
        running: 0,
        oldestQueuedAt: null,
      });
      expect(logError).toHaveBeenCalledWith(
        'Could not read grading workers from Redis',
        err.stack,
      );
    });
  });

  describe('detail', () => {
    const makeRun = (
      type: SubmissionTypeEnum,
      overrides: Partial<GradingRun> = {},
      submissionOverrides: Partial<Submission> = {},
    ): GradingRun =>
      Object.assign(new GradingRun(), {
        id: 10,
        runNumber: 2,
        status: GradingStatusEnum.ERROR,
        graderFileName: 'grader-v1.zip',
        configSnapshot: { image: 'node:20-bullseye' },
        submission: Object.assign(new Submission(), {
          id: 30,
          status: GradingStatusEnum.ERROR,
          content: '30_7_1.zip',
          solution: {
            step: {
              submissionType: { type },
              gradingType: { type: GradingTypeEnum.AUTOGRADE },
            },
          },
          ...submissionOverrides,
        }),
        ...overrides,
      });

    const siblings = (...ids: number[]) =>
      ids.map((id, i) =>
        Object.assign(new GradingRun(), {
          id,
          runNumber: ids.length - i,
          trigger: GradingRunTriggerEnum.SUBMISSION,
          status: GradingStatusEnum.ERROR,
          queuedAt: new Date('2026-09-30T12:00:00.000Z'),
        }),
      );

    it('404s a run the user cannot see', async () => {
      await expect(service.detail(teacher, 10)).rejects.toThrow(
        new NotFoundException('Grading run with id 10 not found'),
      );
      expect(em.findOneOrFail).not.toHaveBeenCalled();
    });

    it('shows a file-upload run to its course teacher, including the config', async () => {
      em.execute.mockResolvedValueOnce([makeRow({ status: 'ERROR' })]);
      const run = makeRun(SubmissionTypeEnum.FileUpload, {
        requestedBy: Object.assign(new User(), { email: 't@test.local' }),
        jobId: 'job-1',
        stdout: 'out',
        stdoutTruncated: true,
      });
      em.findOneOrFail.mockResolvedValue(run);
      em.find.mockResolvedValue(siblings(10, 9));

      const result = await service.detail(teacher, 10);

      expect(executed(0).params.at(-1)).toBe(10);
      expect(em.find).toHaveBeenCalledWith(
        GradingRun,
        { submission: 30 },
        expect.objectContaining({ orderBy: { runNumber: 'desc' } }),
      );
      expect(access).toHaveBeenCalledWith(
        path.join(getGradingFilesDir(), 'grader-v1.zip'),
      );
      expect(access).toHaveBeenCalledWith(
        path.join(getSubmissionsDir(), '30_7_1.zip'),
      );
      expect(result).toMatchObject({
        id: 10,
        requestedByEmail: 't@test.local',
        jobId: 'job-1',
        workerId: null,
        image: null,
        graderFileName: 'grader-v1.zip',
        graderFileAvailable: true,
        submissionFileAvailable: true,
        submissionText: null,
        stdout: 'out',
        stdoutTruncated: true,
        stderr: null,
        configSnapshot: { image: 'node:20-bullseye' },
        canRerun: true,
      });
      expect(result.submissionRuns).toEqual([
        {
          id: 10,
          runNumber: 2,
          trigger: GradingRunTriggerEnum.SUBMISSION,
          status: GradingStatusEnum.ERROR,
          queuedAt: '2026-09-30T12:00:00.000Z',
        },
        expect.objectContaining({ id: 9, runNumber: 1 }),
      ]);
    });

    it('hides the config from a TA and reports files that are gone', async () => {
      em.execute
        .mockResolvedValueOnce([{ n: 1 }])
        .mockResolvedValueOnce([makeRow()]);
      em.findOneOrFail.mockResolvedValue(
        makeRun(SubmissionTypeEnum.FileUpload),
      );
      access.mockRejectedValue(new Error('ENOENT'));

      const result = await service.detail(ta, 10);
      expect(result).toMatchObject({
        configSnapshot: null,
        graderFileAvailable: false,
        submissionFileAvailable: false,
      });
    });

    it('shows the config to a platform admin', async () => {
      em.execute.mockResolvedValueOnce([makeRow({ course_teacher_id: 99 })]);
      em.findOneOrFail.mockResolvedValue(
        makeRun(SubmissionTypeEnum.FileUpload, { configSnapshot: undefined }),
      );
      const result = await service.detail(admin, 10);
      expect(result.configSnapshot).toBeNull();
      expect(result.requestedByEmail).toBeNull();
    });

    it('includes text answers, truncated to 64 KiB, and checks no submission file', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      em.findOneOrFail.mockResolvedValue(
        makeRun(
          SubmissionTypeEnum.PlainText,
          { graderFileName: null },
          { content: 'x'.repeat(70 * 1024) },
        ),
      );
      const result = await service.detail(teacher, 10);
      expect(result.submissionText).toHaveLength(64 * 1024);
      expect(result.submissionFileAvailable).toBe(false);
      expect(result.graderFileAvailable).toBe(false);
      expect(access).not.toHaveBeenCalled();
    });

    it('shows an empty rich-text answer as an empty string', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      em.findOneOrFail.mockResolvedValue(
        makeRun(SubmissionTypeEnum.RichText, {}, { content: undefined }),
      );
      expect((await service.detail(teacher, 10)).submissionText).toBe('');
    });

    it('offers a rerun for any run whose submission is finished on an autograded step', async () => {
      const detailFor = async (
        overrides: Partial<GradingRun>,
        submissionOverrides: Partial<Submission>,
      ) => {
        em.execute.mockResolvedValueOnce([makeRow()]);
        em.findOneOrFail.mockResolvedValueOnce(
          makeRun(SubmissionTypeEnum.None, overrides, submissionOverrides),
        );
        return (await service.detail(teacher, 10)).canRerun;
      };
      // An older run of the submission still re-runs the submission
      em.find.mockResolvedValue(siblings(11, 10));

      expect(await detailFor({}, { status: GradingStatusEnum.GRADED })).toBe(
        true,
      );
      expect(
        await detailFor(
          { status: GradingStatusEnum.GRADED },
          { status: GradingStatusEnum.ERROR },
        ),
      ).toBe(true);
      expect(await detailFor({}, { status: GradingStatusEnum.QUEUED })).toBe(
        false,
      );
      expect(await detailFor({}, { status: GradingStatusEnum.RUNNING })).toBe(
        false,
      );
      const manualStep = {
        submissionType: { type: SubmissionTypeEnum.None },
        gradingType: { type: GradingTypeEnum.CHECKOFF },
      };
      expect(
        await detailFor(
          {},
          {
            status: GradingStatusEnum.GRADED,
            solution: stub<Submission['solution']>({ step: stub(manualStep) }),
          },
        ),
      ).toBe(false);
    });
  });

  describe('submissionDetail', () => {
    const submissionRow = (overrides: Record<string, unknown> = {}) => ({
      id: 30,
      student_id: 7,
      student_email: 'jane.doe+cs@test.local',
      student_name: 'Jane Doe',
      course_id: 1,
      course_title: 'CS',
      assignment_id: 2,
      assignment_title: 'HW1',
      step_id: 3,
      step_order: 1,
      step_points: 10,
      is_staff_submission: false,
      ...overrides,
    });

    const makeSubmission = (
      type: SubmissionTypeEnum,
      overrides: Partial<Submission> = {},
      gradingType = GradingTypeEnum.AUTOGRADE,
    ): Submission =>
      Object.assign(new Submission(), {
        id: 30,
        status: GradingStatusEnum.GRADED,
        grade: 8,
        feedback_html: '<p>Nice</p>',
        content: '30_7_1.zip',
        createdAt: new Date('2026-09-30T11:59:00.000Z'),
        solution: {
          id: 4,
          step: {
            submissionType: { type },
            gradingType: { type: gradingType },
          },
        },
        ...overrides,
      });

    const attempt = (id: number, status = GradingStatusEnum.GRADED) =>
      Object.assign(new Submission(), {
        id,
        status,
        grade: null,
        createdAt: new Date('2026-09-30T11:00:00.000Z'),
      });

    it('404s a submission the user cannot see, without loading it', async () => {
      await expect(service.submissionDetail(teacher, 30)).rejects.toThrow(
        new NotFoundException('Submission with id 30 not found'),
      );
      expect(executed(0).sql).toContain('from "submission" s');
      expect(executed(0).params).toEqual([5, 5, 'TEACHING_ASSISTANT', 30]);
      expect(em.findOneOrFail).not.toHaveBeenCalled();
    });

    it('forbids students who TA nothing', async () => {
      em.execute.mockResolvedValueOnce([{ n: 0 }]);
      await expect(service.submissionDetail(ta, 30)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('returns the submission with its runs, newest first, and every attempt', async () => {
      em.execute
        .mockResolvedValueOnce([submissionRow()])
        .mockResolvedValueOnce([
          makeRow({ id: 11, run_number: 2 }),
          makeRow({ id: 10, run_number: 1, status: 'ERROR' }),
        ]);
      em.findOneOrFail.mockResolvedValue(
        makeSubmission(SubmissionTypeEnum.FileUpload, {
          gradedBy: Object.assign(new User(), {
            email: 'ta@test.local',
            firstName: 'Tess',
            lastName: 'Ay',
          }),
        }),
      );
      em.find.mockResolvedValue([
        attempt(29, GradingStatusEnum.ERROR),
        attempt(30),
        attempt(31),
      ]);

      const result = await service.submissionDetail(teacher, 30);

      expect(executed(1).sql).toContain('order by r."run_number" desc');
      expect(executed(1).params).toEqual([30]);
      expect(em.find).toHaveBeenCalledWith(
        Submission,
        { solution: 4 },
        expect.objectContaining({ orderBy: { id: 'asc' } }),
      );
      expect(access).toHaveBeenCalledWith(
        path.join(getSubmissionsDir(), '30_7_1.zip'),
      );
      expect(result).toMatchObject({
        id: 30,
        attemptNumber: 2,
        status: GradingStatusEnum.GRADED,
        grade: 8,
        gradingError: null,
        submittedAt: '2026-09-30T11:59:00.000Z',
        gradedByEmail: 'ta@test.local',
        gradedByName: 'Tess Ay',
        feedbackHtml: '<p>Nice</p>',
        isAutograded: true,
        submissionType: SubmissionTypeEnum.FileUpload,
        submissionText: null,
        submissionFileAvailable: true,
        canRerun: true,
        studentName: 'Jane Doe',
        courseTitle: 'CS',
        stepPoints: 10,
      });
      expect(result.runs.map((r) => [r.id, r.runNumber])).toEqual([
        [11, 2],
        [10, 1],
      ]);
      expect(result.runs[1]).toMatchObject({
        status: 'ERROR',
        submissionId: 30,
      });
      expect(result.attempts).toEqual([
        {
          id: 29,
          attemptNumber: 1,
          status: GradingStatusEnum.ERROR,
          grade: null,
          submittedAt: '2026-09-30T11:00:00.000Z',
        },
        expect.objectContaining({ id: 30, attemptNumber: 2 }),
        expect.objectContaining({ id: 31, attemptNumber: 3 }),
      ]);
    });

    it('shows a checked-off text answer with no runs, and no rerun', async () => {
      em.execute
        .mockResolvedValueOnce([submissionRow()])
        .mockResolvedValueOnce([]);
      em.findOneOrFail.mockResolvedValue(
        makeSubmission(
          SubmissionTypeEnum.PlainText,
          { content: 'my answer', feedback_html: '', grade: undefined },
          GradingTypeEnum.CHECKOFF,
        ),
      );
      em.find.mockResolvedValue([attempt(30)]);

      const result = await service.submissionDetail(teacher, 30);
      expect(result).toMatchObject({
        attemptNumber: 1,
        grade: null,
        feedbackHtml: null,
        gradedByName: null,
        isAutograded: false,
        submissionText: 'my answer',
        submissionFileAvailable: false,
        canRerun: false,
        runs: [],
      });
      expect(access).not.toHaveBeenCalled();
    });

    it('offers no rerun while the submission is being graded', async () => {
      em.execute
        .mockResolvedValueOnce([submissionRow()])
        .mockResolvedValueOnce([makeRow({ status: 'RUNNING' })]);
      em.findOneOrFail.mockResolvedValue(
        makeSubmission(SubmissionTypeEnum.None, {
          status: GradingStatusEnum.RUNNING,
        }),
      );
      em.find.mockResolvedValue([attempt(30)]);
      expect((await service.submissionDetail(teacher, 30)).canRerun).toBe(
        false,
      );
    });
  });

  describe('submissionUploadFile', () => {
    it('returns the zip of a visible submission', async () => {
      em.execute.mockResolvedValueOnce([
        { id: 30, student_email: 'jane.doe+cs@test.local' },
      ]);
      em.findOneOrFail.mockResolvedValue(
        Object.assign(new Submission(), {
          id: 30,
          content: '30_7_1.zip',
          solution: {
            step: { submissionType: { type: SubmissionTypeEnum.FileUpload } },
          },
        }),
      );
      await expect(service.submissionUploadFile(teacher, 30)).resolves.toEqual({
        filePath: path.join(getSubmissionsDir(), '30_7_1.zip'),
        downloadName: 'submission-30-jane.doe_cs.zip',
        mimeType: 'application/zip',
      });
    });

    it('404s a submission the user cannot see', async () => {
      await expect(service.submissionUploadFile(teacher, 30)).rejects.toThrow(
        new NotFoundException('Submission with id 30 not found'),
      );
    });
  });

  describe('submissionFile', () => {
    const mockSubmission = (type: SubmissionTypeEnum, content?: string) =>
      em.findOneOrFail.mockResolvedValue(
        Object.assign(new Submission(), {
          id: 30,
          content,
          solution: { step: { submissionType: { type } } },
        }),
      );

    it('returns the stored zip with a safe download name', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      mockSubmission(SubmissionTypeEnum.FileUpload, '../../etc/30_7_1.zip');

      await expect(service.submissionFile(teacher, 10)).resolves.toEqual({
        // basename keeps a bad stored value inside the submissions folder
        filePath: path.join(getSubmissionsDir(), '30_7_1.zip'),
        downloadName: 'submission-30-jane.doe_cs.zip',
        mimeType: 'application/zip',
      });
      expect(em.findOneOrFail).toHaveBeenCalledWith(
        Submission,
        { id: 30 },
        { populate: ['solution.step.submissionType'] },
      );
    });

    it('returns a File submission under its original name and type', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      mockSubmission(SubmissionTypeEnum.File, '30_7_1__diagram.png');

      await expect(service.submissionFile(teacher, 10)).resolves.toEqual({
        filePath: path.join(getSubmissionsDir(), '30_7_1__diagram.png'),
        downloadName: 'submission-30-jane.doe_cs-diagram.png',
        mimeType: 'image/png',
      });
    });

    it('404s a submission that is not a file upload', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      mockSubmission(SubmissionTypeEnum.PlainText, 'answer');
      await expect(service.submissionFile(teacher, 10)).rejects.toThrow(
        'This submission has no uploaded file',
      );
    });

    it('404s a file upload with nothing stored', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      mockSubmission(SubmissionTypeEnum.FileUpload, '');
      await expect(service.submissionFile(teacher, 10)).rejects.toThrow(
        'This submission has no uploaded file',
      );
    });

    it('404s when the file has been deleted from storage', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      mockSubmission(SubmissionTypeEnum.FileUpload, '30_7_1.zip');
      access.mockRejectedValue(new Error('ENOENT'));
      await expect(service.submissionFile(teacher, 10)).rejects.toThrow(
        new NotFoundException('The uploaded file is no longer stored'),
      );
    });
  });

  describe('graderFile', () => {
    it('returns the grading file the run used', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      await expect(service.graderFile(teacher, 10)).resolves.toEqual({
        filePath: path.join(getGradingFilesDir(), 'grader-v1.zip'),
        downloadName: 'grader-step-3-grader-v1.zip',
      });
    });

    it('404s a run that recorded no grading file', async () => {
      em.execute.mockResolvedValueOnce([makeRow({ grader_file_name: null })]);
      await expect(service.graderFile(teacher, 10)).rejects.toThrow(
        'This run did not record its grading file',
      );
      expect(access).not.toHaveBeenCalled();
    });

    it('404s a grading file that has since been replaced', async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      access.mockRejectedValue(new Error('ENOENT'));
      await expect(service.graderFile(teacher, 10)).rejects.toThrow(
        'This grading file has been replaced and is no longer stored',
      );
    });
  });

  describe('rerunRun', () => {
    it('404s a run the user cannot see', async () => {
      await expect(service.rerunRun(teacher, 10)).rejects.toThrow(
        new NotFoundException('Grading run with id 10 not found'),
      );
      expect(requeueSubmission).not.toHaveBeenCalled();
    });

    it("requeues the run's submission and returns the new run", async () => {
      em.execute.mockResolvedValueOnce([makeRow()]);
      const submission = Object.assign(new Submission(), {
        id: 30,
        status: GradingStatusEnum.GRADED,
      });
      em.findOneOrFail.mockResolvedValue(submission);

      await expect(service.rerunRun(teacher, 10)).resolves.toEqual({
        runId: 77,
      });
      expect(em.findOneOrFail).toHaveBeenCalledWith(Submission, { id: 30 });
      expect(requeueSubmission).toHaveBeenCalledWith(submission, teacher);
    });
  });

  describe('rerunLatest', () => {
    const sub = (id: number) => Object.assign(new Submission(), { id });

    it('404s a step outside the user’s courses', async () => {
      await expect(service.rerunLatest(teacher, 3)).rejects.toThrow(
        new NotFoundException('Step with id 3 not found'),
      );
      expect(executed(0).params).toEqual([
        3,
        teacher.id,
        teacher.id,
        CourseMembershipRole.TEACHING_ASSISTANT,
      ]);
      expect(em.find).not.toHaveBeenCalled();
    });

    it("requeues each student's latest submission together", async () => {
      em.execute
        .mockResolvedValueOnce([{ id: 3 }])
        .mockResolvedValueOnce([{ id: 34 }, { id: 31 }]);
      const subs = [sub(31), sub(34)];
      em.find.mockResolvedValue(subs);
      const outcome = {
        requeued: 1,
        skipped: [{ submissionId: 34, reason: 'Still being graded' }],
      };
      requeueSubmissions.mockResolvedValueOnce(outcome);

      await expect(service.rerunLatest(admin, 3)).resolves.toEqual(outcome);
      expect(executed(0).params).toEqual([3]);
      const { sql, params } = executed(1);
      expect(sql).toContain('distinct on (s."solution_id")');
      expect(sql).toContain('order by s."solution_id", s."id" desc');
      expect(params).toEqual([3]);
      expect(em.find).toHaveBeenCalledWith(
        Submission,
        { id: { $in: [34, 31] } },
        { orderBy: { id: 'asc' } },
      );
      expect(requeueSubmissions).toHaveBeenCalledWith(subs, admin);
    });

    it('queues nothing when the step has no submissions', async () => {
      em.execute.mockResolvedValueOnce([{ id: 3 }]).mockResolvedValueOnce([]);

      await expect(service.rerunLatest(admin, 3)).resolves.toEqual({
        requeued: 0,
        skipped: [],
      });
      expect(em.find).not.toHaveBeenCalled();
    });

    it('rejects rerunning a step in an archived course', async () => {
      em.execute.mockResolvedValueOnce([
        { id: 3, archived_at: '2026-12-01T00:00:00.000Z' },
      ]);

      await expect(service.rerunLatest(teacher, 3)).rejects.toThrow(
        'This course is archived and read-only.',
      );
      expect(requeueSubmissions).not.toHaveBeenCalled();
    });
  });

  describe('archived course canRerun flags', () => {
    it('sets canRerun to false on run detail when the course is archived', async () => {
      em.execute.mockResolvedValueOnce([
        makeRow({ course_archived_at: '2026-12-01T00:00:00.000Z' }),
      ]);
      const submission = Object.assign(new Submission(), {
        id: 30,
        status: GradingStatusEnum.GRADED,
        solution: {
          step: {
            submissionType: { type: SubmissionTypeEnum.PlainText },
            gradingType: { type: GradingTypeEnum.AUTOGRADE },
          },
        },
      });
      em.findOneOrFail.mockResolvedValue(
        Object.assign(new GradingRun(), {
          id: 10,
          submission,
          stdoutTruncated: false,
          stderrTruncated: false,
          reportTruncated: false,
          activityStatus: ActivityStatusEnum.NOT_REQUESTED,
        }),
      );
      em.find.mockResolvedValue([]);

      const detail = await service.detail(teacher, 10);
      expect(detail.canRerun).toBe(false);
    });
  });
});
