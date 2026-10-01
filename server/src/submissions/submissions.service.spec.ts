import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  MAX_STATUS_IDS_PER_REQUEST,
  SubmissionsService,
} from './submissions.service';
import { UsersService } from '../users/users.service';
import { StepsService } from '../steps/steps.service';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { CoursesService } from '../courses/courses.service';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { StepCompletionService } from './step-completion.service';
import { Submission } from './entities/submission.entity';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { User } from '../users/entities/user.entity';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingType } from '../grading-type/entities/grading-type.entity';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { GradingStatusEnum } from './enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { createQueuedRun } from '../grading-runs/createQueuedRun';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';

vi.mock('../grading-runs/createQueuedRun', () => ({
  createQueuedRun: vi.fn(),
}));

// The entities here are plain objects, not managed by an EntityManager, so assign() just copies
vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: <T extends object>(entity: T) => ({
      assign: (data: Partial<T>) => Object.assign(entity, data),
    }),
  };
});

describe('SubmissionsService', () => {
  const student: JwtPayload = {
    id: 7,
    email: 'student@test.local',
    role: Role.STUDENT,
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'admin@test.local',
    role: Role.PLATFORM_ADMIN,
  };

  let em: ReturnType<typeof createMockEntityManager> & {
    populate: ReturnType<typeof vi.fn>;
  };
  let queueAdd: ReturnType<typeof vi.fn>;
  let stepsFindOne: ReturnType<typeof vi.fn>;
  let assignmentsFindOne: ReturnType<typeof vi.fn>;
  let findSolution: ReturnType<typeof vi.fn>;
  let createSolution: ReturnType<typeof vi.fn>;
  let saveFile: ReturnType<typeof vi.fn>;
  let evaluateStepCompletion: ReturnType<typeof vi.fn>;
  let service: SubmissionsService;
  let run: GradingRun;

  const makeStep = (overrides: Partial<Step> = {}): Step =>
    Object.assign(new Step(), {
      id: 3,
      order: 1,
      points: 10,
      max_attempts: null,
      gradingFileName: 'grader.zip',
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
      gradingType: { id: 1, type: GradingTypeEnum.AUTOGRADE },
      submissionType: { id: 1, type: SubmissionTypeEnum.FileUpload },
      assignment: { id: 2 },
      ...overrides,
    });

  const gradingType = (id: number, type: GradingTypeEnum) =>
    Object.assign(new GradingType(), { id, type });

  const makeAssignment = (mode = StepProgressionModeEnum.FREE): Assignment =>
    Object.assign(new Assignment(), { id: 2, stepProgressionMode: mode });

  const makeSolution = (overrides: Partial<Solution> = {}): Solution =>
    Object.assign(new Solution(), {
      id: 11,
      attempts: 0,
      isComplete: false,
      ...overrides,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    em = Object.assign(createMockEntityManager(), {
      populate: vi.fn(async (entity: unknown) => entity),
    });
    // The service reloads the submission at the end; tests of create() stub that out
    run = Object.assign(new GradingRun(), { id: 99 });
    vi.mocked(createQueuedRun).mockResolvedValue(run);
    queueAdd = vi.fn().mockResolvedValue({ id: 'job-1' });
    stepsFindOne = vi.fn().mockResolvedValue(makeStep());
    assignmentsFindOne = vi.fn().mockResolvedValue(makeAssignment());
    findSolution = vi.fn().mockResolvedValue(null);
    createSolution = vi.fn(async () => makeSolution());
    saveFile = vi.fn().mockResolvedValue('3_7_123.zip');
    evaluateStepCompletion = vi.fn().mockResolvedValue(true);

    service = new SubmissionsService(
      asEntityManager(em),
      stub<UsersService>({
        findOne: vi.fn(async (id: number) => Object.assign(new User(), { id })),
      }),
      stub<StepsService>({ findOne: stepsFindOne }),
      stub<SubmissionStorageService>({ saveFile }),
      stub<SolutionService>({
        findByStepIdAndUserId: findSolution,
        create: createSolution,
      }),
      stub<CoursesService>({}),
      stub<GradingQueueService>({
        queue: stub<GradingQueueService['queue']>({ add: queueAdd }),
      }),
      stub<AssignmentsService>({ findOne: assignmentsFindOne }),
      stub<StepCompletionService>({ evaluateStepCompletion }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('create', () => {
    let reload: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      reload = vi
        .spyOn(service, 'findOne')
        .mockImplementation(async (id: number) =>
          Object.assign(new Submission(), { id }),
        );
    });

    it('queues an autograded submission with the grader file and records the job id', async () => {
      const file = stub<Express.Multer.File>({ buffer: Buffer.from('zip') });

      await service.create({ step_id: 3 }, student, file);

      expect(saveFile).toHaveBeenCalledWith(file, 3, student.id);
      const created = em.create.mock.calls.find(([e]) => e === Submission);
      expect(created?.[1]).toMatchObject({
        content: '3_7_123.zip',
        grade: null,
        status: GradingStatusEnum.QUEUED,
        gradingQueuedAt: expect.any(Date),
      });
      expect(createQueuedRun).toHaveBeenCalledWith(
        asEntityManager(em),
        expect.objectContaining({ content: '3_7_123.zip' }),
        GradingRunTriggerEnum.SUBMISSION,
        { graderFileName: 'grader.zip' },
      );
      expect(queueAdd).toHaveBeenCalledWith('grading', {
        type: SubmissionTypeEnum.FileUpload,
        content: '3_7_123.zip',
        instructorCodeName: 'grader.zip',
        submissionId: undefined,
        runId: 99,
      });
      expect(run.jobId).toBe('job-1');
      expect(reload).toHaveBeenCalled();
    });

    it('creates the solution on the first attempt and counts the attempt', async () => {
      const solution = makeSolution();
      createSolution.mockResolvedValue(solution);
      stepsFindOne.mockResolvedValue(
        makeStep({
          gradingType: gradingType(2, GradingTypeEnum.CHECKOFF),
          gradingFileName: undefined,
        }),
      );

      await service.create({ step_id: 3, content: 'my answer' }, student);

      expect(createSolution).toHaveBeenCalled();
      expect(solution.attempts).toBe(1);
      const created = em.create.mock.calls.find(([e]) => e === Submission);
      expect(created?.[1]).toMatchObject({
        content: 'my answer',
        status: GradingStatusEnum.AWAITING_REVIEW,
        gradingQueuedAt: null,
      });
      // Manually graded work never touches the queue
      expect(createQueuedRun).not.toHaveBeenCalled();
      expect(queueAdd).not.toHaveBeenCalled();
    });

    it('rolls back the attempt and returns 503 when the queue is down', async () => {
      const solution = makeSolution({ attempts: 2 });
      findSolution.mockResolvedValue(solution);
      queueAdd.mockRejectedValue(new Error('ECONNREFUSED'));

      await expect(
        service.create({ step_id: 3, content: 'x' }, student),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(solution.attempts).toBe(2);
      expect(em.remove).toHaveBeenCalledWith(run);
      expect(em.remove).toHaveBeenCalledWith(
        expect.objectContaining({ status: GradingStatusEnum.QUEUED }),
      );
      expect(reload).not.toHaveBeenCalled();
    });

    it('blocks a locked step in a sequential assignment', async () => {
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      vi.spyOn(service, 'isStepUnlocked').mockResolvedValue(false);

      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        'You must complete the previous steps before accessing this step',
      );
    });

    it('lets platform admins skip the sequential lock and the attempt limit', async () => {
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      const unlocked = vi.spyOn(service, 'isStepUnlocked');
      stepsFindOne.mockResolvedValue(makeStep({ max_attempts: 1 }));
      findSolution.mockResolvedValue(makeSolution({ attempts: 5 }));

      await service.create({ step_id: 3, content: 'x' }, admin);

      expect(unlocked).not.toHaveBeenCalled();
      // Admins also skip the pending-submission check
      expect(em.findOne).not.toHaveBeenCalledWith(
        Submission,
        expect.anything(),
      );
    });

    it.each([
      [0, 0, 'This step does not accept submissions.'],
      [1, 1, "You've used all 1 attempt for this step."],
      [3, 3, "You've used all 3 attempts for this step."],
    ])(
      'with max_attempts %i and %i used, refuses with "%s"',
      async (max, used, message) => {
        stepsFindOne.mockResolvedValue(makeStep({ max_attempts: max }));
        findSolution.mockResolvedValue(
          used > 0 ? makeSolution({ attempts: used }) : null,
        );

        await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
          new ConflictException(message),
        );
      },
    );

    it('refuses while an earlier submission is still being graded', async () => {
      findSolution.mockResolvedValue(makeSolution({ attempts: 1 }));
      em.findOne.mockResolvedValue(new Submission());

      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        /has not been graded yet/,
      );
    });

    it('refuses steps with grading type NONE', async () => {
      stepsFindOne.mockResolvedValue(
        makeStep({ gradingType: gradingType(3, GradingTypeEnum.NONE) }),
      );
      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        /grading type NONE/,
      );
    });

    it('refuses an autograded step that has no grader file', async () => {
      stepsFindOne.mockResolvedValue(makeStep({ gradingFileName: undefined }));
      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        'No grading file configured for step id 3',
      );
      expect(createSolution).not.toHaveBeenCalled();
    });
  });

  describe('requeueFailedSubmission', () => {
    const failed = () =>
      Object.assign(new Submission(), {
        id: 5,
        content: 'work.zip',
        status: GradingStatusEnum.ERROR,
        gradingError: 'boom',
        gradingQueuedAt: new Date('2026-01-01T00:00:00Z'),
        gradingStartedAt: new Date('2026-01-01T00:00:01Z'),
        gradingFinishedAt: new Date('2026-01-01T00:00:02Z'),
        solution: { step: makeStep() },
      });

    it('requeues a failed submission as a REGRADE run', async () => {
      const submission = failed();

      await service.requeueFailedSubmission(submission, admin);

      expect(submission).toMatchObject({
        status: GradingStatusEnum.QUEUED,
        gradingError: null,
        gradingStartedAt: null,
        gradingFinishedAt: null,
      });
      expect(createQueuedRun).toHaveBeenCalledWith(
        asEntityManager(em),
        submission,
        GradingRunTriggerEnum.REGRADE,
        { graderFileName: 'grader.zip', requestedByUserId: admin.id },
      );
      expect(queueAdd).toHaveBeenCalledWith(
        'grading',
        expect.objectContaining({ submissionId: 5, runId: 99 }),
      );
    });

    it('restores the previous state and returns 503 when the queue is down', async () => {
      const submission = failed();
      const before = { ...submission };
      queueAdd.mockRejectedValue(new Error('down'));

      await expect(
        service.requeueFailedSubmission(submission, admin),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(em.remove).toHaveBeenCalledWith(run);
      expect(submission).toMatchObject({
        status: GradingStatusEnum.ERROR,
        gradingError: 'boom',
        gradingQueuedAt: before.gradingQueuedAt,
        gradingStartedAt: before.gradingStartedAt,
        gradingFinishedAt: before.gradingFinishedAt,
      });
    });

    it('restores the state and rethrows a conflict when the grader file is gone', async () => {
      const submission = failed();
      submission.solution.step.gradingFileName = undefined;

      await expect(
        service.requeueFailedSubmission(submission, admin),
      ).rejects.toThrow(ConflictException);
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
      expect(queueAdd).not.toHaveBeenCalled();
    });

    it('only re-runs autograded steps', async () => {
      const submission = failed();
      submission.solution.step.gradingType.type = GradingTypeEnum.CHECKOFF;
      await expect(
        service.requeueFailedSubmission(submission, admin),
      ).rejects.toThrow(/autograded steps/);
    });

    it('only re-runs submissions whose grading failed', async () => {
      const submission = Object.assign(failed(), {
        status: GradingStatusEnum.GRADED,
      });
      await expect(
        service.requeueFailedSubmission(submission, admin),
      ).rejects.toThrow(/current status: GRADED/);
      expect(createQueuedRun).not.toHaveBeenCalled();
    });
  });

  describe('grading status', () => {
    const qb = {
      where: vi.fn(),
      leftJoin: vi.fn(),
      join: vi.fn(),
      andWhere: vi.fn(),
      orderBy: vi.fn(),
      getSingleResult: vi.fn(),
      getResult: vi.fn(),
    };

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:01:00Z'));
      for (const fn of [
        qb.where,
        qb.leftJoin,
        qb.join,
        qb.andWhere,
        qb.orderBy,
      ]) {
        fn.mockReturnValue(qb);
      }
      em.createQueryBuilder.mockReturnValue(qb);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('reports queue wait and grading time for a finished run', async () => {
      qb.getSingleResult.mockResolvedValue(
        Object.assign(new Submission(), {
          id: 5,
          status: GradingStatusEnum.GRADED,
          grade: 9,
          gradingError: 'stale',
          createdAt: new Date('2026-01-01T00:00:00Z'),
          gradingQueuedAt: new Date('2026-01-01T00:00:00Z'),
          gradingStartedAt: new Date('2026-01-01T00:00:10Z'),
          gradingFinishedAt: new Date('2026-01-01T00:00:25Z'),
        }),
      );

      const status = await service.getGradingStatus(5, student);

      expect(status).toMatchObject({
        submissionId: 5,
        status: GradingStatusEnum.GRADED,
        isFinal: true,
        grade: 9,
        // Only failed runs report an error reason
        errorReason: null,
        sinceSubmissionMs: 60_000,
        queueWaitMs: 10_000,
        gradingDurationMs: 15_000,
      });
    });

    it('measures a still-queued run up to now, with no grading time', async () => {
      qb.getSingleResult.mockResolvedValue(
        Object.assign(new Submission(), {
          id: 5,
          status: GradingStatusEnum.QUEUED,
          createdAt: new Date('2026-01-01T00:00:30Z'),
          gradingQueuedAt: new Date('2026-01-01T00:00:30Z'),
        }),
      );

      const status = await service.getGradingStatus(5, student);

      expect(status).toMatchObject({
        isFinal: false,
        grade: null,
        queueWaitMs: 30_000,
        gradingDurationMs: null,
        startedAt: null,
      });
    });

    it('reports the error reason for a failed run', async () => {
      qb.getSingleResult.mockResolvedValue(
        Object.assign(new Submission(), {
          id: 5,
          status: GradingStatusEnum.ERROR,
          gradingError: 'Grader timed out',
        }),
      );

      const status = await service.getGradingStatus(5, student);
      expect(status).toMatchObject({
        isFinal: true,
        errorReason: 'Grader timed out',
        queueWaitMs: null,
      });
    });

    it('throws NotFound when the submission is missing or hidden', async () => {
      qb.getSingleResult.mockResolvedValue(null);
      await expect(service.getGradingStatus(5, student)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('scopes students to their own work or courses they TA', async () => {
      qb.getSingleResult.mockResolvedValue(new Submission());
      await service.getGradingStatus(5, student);
      expect(qb.leftJoin).toHaveBeenCalled();
      expect(qb.where).toHaveBeenCalledWith({
        $or: [{ 'sol.user': student.id }, { 'cm.id': { $ne: null } }],
      });
    });

    it('does not scope platform admins', async () => {
      qb.getSingleResult.mockResolvedValue(new Submission());
      await service.getGradingStatus(5, admin);
      expect(qb.where).not.toHaveBeenCalled();
    });

    it('skips the query for an empty batch', async () => {
      await expect(service.getGradingStatuses([], student)).resolves.toEqual(
        [],
      );
      expect(em.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('maps each submission in a batch', async () => {
      qb.getResult.mockResolvedValue([
        Object.assign(new Submission(), {
          id: 1,
          status: GradingStatusEnum.QUEUED,
        }),
        Object.assign(new Submission(), {
          id: 2,
          status: GradingStatusEnum.GRADED,
        }),
      ]);

      const statuses = await service.getGradingStatuses([1, 2], student);
      expect(statuses.map((s) => [s.submissionId, s.isFinal])).toEqual([
        [1, false],
        [2, true],
      ]);
    });

    it('caps a batch at a sensible size', () => {
      expect(MAX_STATUS_IDS_PER_REQUEST).toBe(100);
    });
  });

  describe('isStepUnlocked', () => {
    it('always unlocks steps in a free assignment', async () => {
      await expect(
        service.isStepUnlocked(
          student,
          makeStep({ order: 3 }),
          makeAssignment(),
        ),
      ).resolves.toBe(true);
      expect(em.find).not.toHaveBeenCalled();
    });

    it('always unlocks the first step', async () => {
      await expect(
        service.isStepUnlocked(
          student,
          makeStep({ order: 1 }),
          makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
        ),
      ).resolves.toBe(true);
    });

    it('needs every earlier step complete', async () => {
      em.find.mockResolvedValue([makeStep({ id: 1 }), makeStep({ id: 2 })]);
      em.findOne
        .mockResolvedValueOnce(makeSolution({ isComplete: true }))
        .mockResolvedValueOnce(makeSolution({ isComplete: false }));

      await expect(
        service.isStepUnlocked(
          student,
          makeStep({ order: 3 }),
          makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
        ),
      ).resolves.toBe(false);
    });

    it('treats an earlier step with no solution as incomplete', async () => {
      em.find.mockResolvedValue([makeStep({ id: 1 })]);
      em.findOne.mockResolvedValue(null);

      await expect(
        service.isStepUnlocked(
          student,
          makeStep({ order: 2 }),
          makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
        ),
      ).resolves.toBe(false);
    });

    it('unlocks once every earlier step is complete', async () => {
      em.find.mockResolvedValue([makeStep({ id: 1 }), makeStep({ id: 2 })]);
      em.findOne.mockResolvedValue(makeSolution({ isComplete: true }));

      await expect(
        service.isStepUnlocked(
          student,
          makeStep({ order: 3 }),
          makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
        ),
      ).resolves.toBe(true);
    });
  });

  describe('findByStepId', () => {
    it('returns the solution', async () => {
      const solution = makeSolution();
      findSolution.mockResolvedValue(solution);
      await expect(service.findByStepId(3, 7)).resolves.toBe(solution);
    });

    it('throws NotFound when there is none', async () => {
      await expect(service.findByStepId(3, 7)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('turns a failed delete into a conflict', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(new Submission());
      em.flush.mockRejectedValue(new Error('fk violation'));

      await expect(service.remove(5, admin)).rejects.toThrow(ConflictException);
    });
  });
});
