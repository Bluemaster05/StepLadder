import {
  onAlias,
  openToStudents,
} from '../assignments/assignment-opening.rule';
import {
  ConflictException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import {
  vi,
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  type MockInstance,
} from 'vitest';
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
import { NotificationsService } from '../notifications/notifications.service';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';
import { Submission } from './entities/submission.entity';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { User } from '../users/entities/user.entity';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingType } from '../grading-type/entities/grading-type.entity';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { SubmissionType } from '../submission-type/entities/submission-type.entity';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { GradingStatusEnum } from './enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import {
  createQueuedRun,
  createQueuedRuns,
} from '../grading-runs/createQueuedRun';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';
import type { EventNotificationsService } from '../notifications/event-notifications.service';
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';

// Every step's grader passed the grader check, unless a test says otherwise
let graderState = StepGraderStateEnum.READY;
vi.mock('../steps/stepGraderStates', () => ({
  graderStatesOf: (_em: unknown, ids: number[]) =>
    Promise.resolve(new Map(ids.map((id) => [id, graderState]))),
}));

vi.mock('../grading-runs/createQueuedRun', () => ({
  createQueuedRun: vi.fn(),
  createQueuedRuns: vi.fn(),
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
    roles: [Role.STUDENT],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'admin@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };

  let em: ReturnType<typeof createMockEntityManager> & {
    execute: ReturnType<typeof vi.fn>;
    populate: ReturnType<typeof vi.fn>;
  };
  let queueAdd: ReturnType<typeof vi.fn>;
  let queueAddBulk: ReturnType<typeof vi.fn>;
  let stepsFindOne: ReturnType<typeof vi.fn>;
  let isStepUnlocked: ReturnType<typeof vi.fn>;
  let isCourseStaff: ReturnType<typeof vi.fn>;
  let assignmentsFindOne: ReturnType<typeof vi.fn>;
  let findSolution: ReturnType<typeof vi.fn>;
  let createSolution: ReturnType<typeof vi.fn>;
  let saveFile: ReturnType<typeof vi.fn>;
  let evaluateStepCompletion: ReturnType<typeof vi.fn>;
  let notifyGradePosted: ReturnType<typeof vi.fn>;
  let queueScan: ReturnType<typeof vi.fn>;
  let notifyGradingHeld: ReturnType<typeof vi.fn>;
  let service: SubmissionsService;
  let run: GradingRun;
  let fileAccess: MockInstance<typeof fs.access>;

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

  // Steps that take a written answer, so no file is needed
  const textType = Object.assign(new SubmissionType(), {
    id: 3,
    type: SubmissionTypeEnum.PlainText,
  });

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
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // Uploaded files are still stored, unless a test says otherwise
    fileAccess = vi.spyOn(fs, 'access').mockResolvedValue(undefined);

    em = Object.assign(createMockEntityManager(), {
      execute: vi.fn().mockResolvedValue([]),
      populate: vi.fn((entity: unknown) => Promise.resolve(entity)),
    });
    // The service reloads the submission at the end; tests of create() stub that out
    run = Object.assign(new GradingRun(), { id: 99 });
    vi.mocked(createQueuedRun).mockResolvedValue(run);
    queueScan = vi.fn();
    notifyGradingHeld = vi.fn().mockResolvedValue(undefined);
    graderState = StepGraderStateEnum.READY;
    queueAdd = vi.fn().mockResolvedValue({ id: 'job-1' });
    queueAddBulk = vi.fn((jobs: unknown[]) =>
      Promise.resolve(jobs.map((_, i) => ({ id: `job-${i}` }))),
    );
    stepsFindOne = vi.fn().mockResolvedValue(makeStep());
    isStepUnlocked = vi.fn().mockResolvedValue(true);
    isCourseStaff = vi.fn().mockResolvedValue(false);
    assignmentsFindOne = vi.fn().mockResolvedValue(makeAssignment());
    findSolution = vi.fn().mockResolvedValue(null);
    createSolution = vi.fn(() => Promise.resolve(makeSolution()));
    saveFile = vi.fn().mockResolvedValue('3_7_123.zip');
    evaluateStepCompletion = vi.fn().mockResolvedValue(true);
    notifyGradePosted = vi.fn().mockResolvedValue(undefined);

    service = new SubmissionsService(
      asEntityManager(em),
      stub<UsersService>({
        findOne: vi.fn((id: number) =>
          Promise.resolve(Object.assign(new User(), { id })),
        ),
      }),
      stub<StepsService>({ findOne: stepsFindOne, isStepUnlocked }),
      stub<SubmissionStorageService>({ saveFile }),
      stub<SolutionService>({
        findByStepIdAndUserId: findSolution,
        create: createSolution,
      }),
      stub<CoursesService>({}),
      stub<GradingQueueService>({
        queue: stub<GradingQueueService['queue']>({
          add: queueAdd,
          addBulk: queueAddBulk,
        }),
      }),
      stub<AssignmentsService>({
        findOne: assignmentsFindOne,
        isCourseStaff,
      }),
      stub<StepCompletionService>({ evaluateStepCompletion }),
      stub<NotificationsService>({ notifyGradePosted }),
      stub<SimilarityQueueService>({ queueScan }),
      stub<EventNotificationsService>({ notifyGradingHeld }),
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
        .mockImplementation((id: number) =>
          Promise.resolve(Object.assign(new Submission(), { id })),
        );
    });

    it('queues an autograded submission with the grader file and records the job id', async () => {
      const file = stub<Express.Multer.File>({
        buffer: Buffer.from('zip'),
        originalname: 'work.zip',
      });

      await service.create({ step_id: 3 }, student, file);

      expect(saveFile).toHaveBeenCalledWith(
        file,
        3,
        student.id,
        SubmissionTypeEnum.FileUpload,
      );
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
        { graderFileName: 'grader.zip', queuedAt: expect.any(Date) },
      );
      expect(queueAdd).toHaveBeenCalledWith(
        'grading',
        {
          type: SubmissionTypeEnum.FileUpload,
          content: '3_7_123.zip',
          instructorCodeName: 'grader.zip',
          submissionId: undefined,
          runId: 99,
        },
        { delay: 0 },
      );
      expect(run.jobId).toBe('job-1');
      expect(reload).toHaveBeenCalled();
    });

    describe("before the step's grader passed the grader check", () => {
      it.each([StepGraderStateEnum.NOT_CHECKED, StepGraderStateEnum.WAITING])(
        'keeps the submission waiting without using an attempt (%s)',
        async (state) => {
          graderState = state;
          const solution = makeSolution({ attempts: 1 });
          findSolution.mockResolvedValue(solution);
          stepsFindOne.mockResolvedValue(
            makeStep({ submissionType: textType, max_attempts: 2 }),
          );

          await service.create({ step_id: 3, content: 'answer' }, student);

          expect(solution.attempts).toBe(1);
          expect(notifyGradingHeld).toHaveBeenCalledTimes(1);
          // Still queued, so it is graded as soon as the grader passes
          expect(queueAdd).toHaveBeenCalledTimes(1);
        },
      );

      it('does not hold a step graded by hand', async () => {
        graderState = StepGraderStateEnum.NOT_CHECKED;
        const solution = makeSolution();
        findSolution.mockResolvedValue(solution);
        stepsFindOne.mockResolvedValue(
          makeStep({
            submissionType: textType,
            gradingType: gradingType(2, GradingTypeEnum.CHECKOFF),
          }),
        );
        await service.create({ step_id: 3, content: 'answer' }, student);
        expect(solution.attempts).toBe(1);
        expect(notifyGradingHeld).not.toHaveBeenCalled();
      });

      it('leaves the attempts alone when the job cannot be queued', async () => {
        graderState = StepGraderStateEnum.NOT_CHECKED;
        const solution = makeSolution({ attempts: 1 });
        findSolution.mockResolvedValue(solution);
        stepsFindOne.mockResolvedValue(makeStep({ submissionType: textType }));
        queueAdd.mockRejectedValue(new Error('redis down'));
        await expect(
          service.create({ step_id: 3, content: 'answer' }, student),
        ).rejects.toThrow();
        expect(solution.attempts).toBe(1);
      });
    });

    it('creates the solution on the first attempt and counts the attempt', async () => {
      const solution = makeSolution();
      createSolution.mockResolvedValue(solution);
      stepsFindOne.mockResolvedValue(
        makeStep({
          gradingType: gradingType(2, GradingTypeEnum.CHECKOFF),
          gradingFileName: undefined,
          submissionType: textType,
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
      stepsFindOne.mockResolvedValue(makeStep({ submissionType: textType }));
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
      isStepUnlocked.mockResolvedValue(false);

      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        'You must complete the previous steps before accessing this step',
      );
      expect(isStepUnlocked).toHaveBeenCalledWith(
        student,
        expect.objectContaining({ id: 3 }),
        expect.objectContaining({ id: 2 }),
      );
    });

    it("lets the course's staff test a step before the earlier ones are done", async () => {
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      isCourseStaff.mockResolvedValue(true);
      stepsFindOne.mockResolvedValue(makeStep({ submissionType: textType }));

      await service.create({ step_id: 3, content: 'x' }, student);

      expect(isStepUnlocked).not.toHaveBeenCalled();
    });

    describe('when the assignment is closed', () => {
      const pastDue = () =>
        Object.assign(makeAssignment(), { due_date: new Date(0) });

      beforeEach(() => {
        assignmentsFindOne.mockResolvedValue(pastDue());
        stepsFindOne.mockResolvedValue(makeStep({ submissionType: textType }));
      });

      it('refuses a student without using an attempt', async () => {
        await expect(
          service.create({ step_id: 3, content: 'x' }, student),
        ).rejects.toThrow(ConflictException);
        expect(createSolution).not.toHaveBeenCalled();
        expect(em.create).not.toHaveBeenCalled();
      });

      it('takes late work when the teacher allows it', async () => {
        assignmentsFindOne.mockResolvedValue(
          Object.assign(pastDue(), { allowLateSubmissions: true }),
        );
        await service.create({ step_id: 3, content: 'x' }, student);
        expect(createSolution).toHaveBeenCalled();
      });

      it("still lets the course's staff test steps", async () => {
        isCourseStaff.mockResolvedValue(true);
        await service.create({ step_id: 3, content: 'x' }, student);
        expect(createSolution).toHaveBeenCalled();
      });
    });

    it('refuses an empty written answer', async () => {
      stepsFindOne.mockResolvedValue(makeStep({ submissionType: textType }));
      await expect(
        service.create({ step_id: 3, content: '  ' }, student),
      ).rejects.toThrow('Write an answer before submitting.');
      expect(createSolution).not.toHaveBeenCalled();
    });

    it('lets platform admins skip the sequential lock and the attempt limit', async () => {
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      const unlocked = isStepUnlocked;
      stepsFindOne.mockResolvedValue(
        makeStep({ max_attempts: 1, submissionType: textType }),
      );
      findSolution.mockResolvedValue(makeSolution({ attempts: 5 }));

      await service.create({ step_id: 3, content: 'x' }, admin);

      expect(unlocked).not.toHaveBeenCalled();
      // Admins also skip the pending-submission check
      expect(em.findOne).not.toHaveBeenCalledWith(
        Submission,
        expect.anything(),
      );
    });

    it('holds a teacher who is also an admin to the same limits as a teacher', async () => {
      const teacherAdmin: JwtPayload = {
        id: 8,
        email: 'ta@test.local',
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      };
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      isStepUnlocked.mockResolvedValue(true);
      stepsFindOne.mockResolvedValue(makeStep({ max_attempts: 1 }));
      findSolution.mockResolvedValue(makeSolution({ attempts: 1 }));

      await expect(
        service.create({ step_id: 3, content: 'x' }, teacherAdmin),
      ).rejects.toThrow("You've used all 1 attempt for this step.");
      expect(isStepUnlocked).toHaveBeenCalled();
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

    describe('when the step has a cooldown', () => {
      const minutesAgo = (minutes: number) =>
        new Date(Date.now() - minutes * 60_000);

      // The latest submission is looked up by the solution alone; the pending one by status
      const lastSubmitted = (createdAt: Date) =>
        em.findOne.mockImplementation((_entity: unknown, where: object) =>
          Promise.resolve(
            'status' in where
              ? null
              : Object.assign(new Submission(), { createdAt }),
          ),
        );

      beforeEach(() => {
        stepsFindOne.mockResolvedValue(
          makeStep({ resubmitCooldownMinutes: 30, submissionType: textType }),
        );
        findSolution.mockResolvedValue(makeSolution({ attempts: 1 }));
      });

      it('refuses another attempt until it ends, without using an attempt', async () => {
        lastSubmitted(minutesAgo(10));
        await expect(
          service.create({ step_id: 3, content: 'x' }, student),
        ).rejects.toThrow('20 minutes');
        expect(em.create).not.toHaveBeenCalled();
      });

      it('takes the attempt once it has ended', async () => {
        lastSubmitted(minutesAgo(31));
        await service.create({ step_id: 3, content: 'x' }, student);
        expect(queueAdd).toHaveBeenCalled();
      });

      it('does not hold back the first attempt', async () => {
        findSolution.mockResolvedValue(null);
        await service.create({ step_id: 3, content: 'x' }, student);
        expect(queueAdd).toHaveBeenCalled();
      });

      it('lets platform admins skip it', async () => {
        lastSubmitted(minutesAgo(1));
        await service.create({ step_id: 3, content: 'x' }, admin);
        expect(queueAdd).toHaveBeenCalled();
      });
    });

    it('holds the job back when the step delays grading', async () => {
      stepsFindOne.mockResolvedValue(
        makeStep({ gradingDelayMinutes: 10, submissionType: textType }),
      );
      const due = new Date(Date.now() + 10 * 60_000);
      vi.mocked(createQueuedRun).mockResolvedValue(
        Object.assign(new GradingRun(), { id: 99, queuedAt: due }),
      );

      await service.create({ step_id: 3, content: 'x' }, student);

      const created = em.create.mock.calls.find(([e]) => e === Submission);
      const { gradingQueuedAt } = created?.[1] as { gradingQueuedAt: Date };
      expect(gradingQueuedAt.getTime()).toBeGreaterThanOrEqual(
        due.getTime() - 1000,
      );
      const { delay } = queueAdd.mock.calls[0][2] as { delay: number };
      expect(delay).toBeGreaterThan(9 * 60_000);
      expect(delay).toBeLessThanOrEqual(10 * 60_000);
    });

    it('allows submitting within granted extra attempts and blocks once exhausted', async () => {
      stepsFindOne.mockResolvedValue(
        makeStep({ max_attempts: 2, submissionType: textType }),
      );
      findSolution.mockResolvedValue(
        makeSolution({ attempts: 2, extraAttempts: 1 }),
      );

      await service.create({ step_id: 3, content: 'attempt 3' }, student);

      findSolution.mockResolvedValue(
        makeSolution({ attempts: 3, extraAttempts: 1 }),
      );
      await expect(
        service.create({ step_id: 3, content: 'attempt 4' }, student),
      ).rejects.toThrow(
        new ConflictException("You've used all 3 attempts for this step."),
      );
    });

    it('refuses while an earlier submission is still being graded', async () => {
      findSolution.mockResolvedValue(makeSolution({ attempts: 1 }));
      em.findOne.mockResolvedValue(new Submission());

      await expect(service.create({ step_id: 3 }, student)).rejects.toThrow(
        /has not been graded yet/,
      );
    });

    it("refuses a file over the step's upload limit, before counting an attempt", async () => {
      stepsFindOne.mockResolvedValue(makeStep({ maxUploadMb: 2 }));
      const big = stub<Express.Multer.File>({
        size: 2 * 1024 * 1024 + 1,
        originalname: 'work.zip',
      });

      await expect(
        service.create({ step_id: 3 }, student, big),
      ).rejects.toThrow(
        new PayloadTooLargeException(
          'This step accepts uploads of at most 2 MB',
        ),
      );
      expect(saveFile).not.toHaveBeenCalled();
      expect(createSolution).not.toHaveBeenCalled();
    });

    it('holds the step to a lowered platform maximum', async () => {
      stepsFindOne.mockResolvedValue(makeStep({ maxUploadMb: 50 }));
      em.findOne.mockResolvedValueOnce({ id: 1, maxUploadMb: 10 });
      const file = stub<Express.Multer.File>({
        size: 11 * 1024 * 1024,
        originalname: 'work.zip',
      });

      await expect(
        service.create({ step_id: 3 }, student, file),
      ).rejects.toThrow('This step accepts uploads of at most 10 MB');
    });

    it('keeps a file exactly at the limit', async () => {
      stepsFindOne.mockResolvedValue(makeStep({ maxUploadMb: 2 }));
      const file = stub<Express.Multer.File>({
        size: 2 * 1024 * 1024,
        originalname: 'work.zip',
      });
      await service.create({ step_id: 3 }, student, file);
      expect(saveFile).toHaveBeenCalledWith(
        file,
        3,
        student.id,
        SubmissionTypeEnum.FileUpload,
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
      stepsFindOne.mockResolvedValue(
        makeStep({ gradingFileName: undefined, submissionType: textType }),
      );
      await expect(
        service.create({ step_id: 3, content: 'x' }, student),
      ).rejects.toThrow(
        'This step has no grader yet. Contact your instructor.',
      );
      expect(createSolution).not.toHaveBeenCalled();
    });
  });

  describe('requeueSubmission', () => {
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

      await service.requeueSubmission(submission, admin);

      // Claimed in one conditional update, so only one concurrent re-run wins
      expect(em.nativeUpdate).toHaveBeenCalledWith(
        Submission,
        {
          id: 5,
          status: { $in: [GradingStatusEnum.GRADED, GradingStatusEnum.ERROR] },
        },
        expect.objectContaining({ status: GradingStatusEnum.QUEUED }),
      );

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
        { delay: 0 },
      );
    });

    it('restores the previous state and returns 503 when the queue is down', async () => {
      const submission = failed();
      const before = { ...submission };
      queueAdd.mockRejectedValue(new Error('down'));

      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(em.remove).toHaveBeenCalledWith(run);
      const restored = {
        status: GradingStatusEnum.ERROR,
        gradingError: 'boom',
        gradingQueuedAt: before.gradingQueuedAt,
        gradingStartedAt: before.gradingStartedAt,
        gradingFinishedAt: before.gradingFinishedAt,
      };
      expect(submission).toMatchObject(restored);
      // The claim is undone in the database too
      expect(em.nativeUpdate).toHaveBeenLastCalledWith(
        Submission,
        { id: 5 },
        restored,
      );
    });

    it('refuses when another re-run claimed the submission first', async () => {
      const submission = failed();
      em.nativeUpdate.mockResolvedValueOnce(0);

      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(
        'This submission was just queued for grading again by someone else',
      );
      expect(createQueuedRun).not.toHaveBeenCalled();
      expect(queueAdd).not.toHaveBeenCalled();
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
    });

    it('undoes the claim when the run cannot be recorded', async () => {
      const submission = failed();
      vi.mocked(createQueuedRun).mockRejectedValueOnce(new Error('db hiccup'));

      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(em.remove).not.toHaveBeenCalled();
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
      expect(em.nativeUpdate).toHaveBeenLastCalledWith(
        Submission,
        { id: 5 },
        expect.objectContaining({ status: GradingStatusEnum.ERROR }),
      );
    });

    it('restores the state and rethrows a conflict when the grader file is gone', async () => {
      const submission = failed();
      submission.solution.step.gradingFileName = undefined;

      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(ConflictException);
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
      expect(queueAdd).not.toHaveBeenCalled();
    });

    it('refuses when the uploaded file was deleted, keeping the grade', async () => {
      const submission = Object.assign(failed(), {
        status: GradingStatusEnum.GRADED,
        grade: 7,
      });
      fileAccess.mockRejectedValueOnce(new Error('ENOENT'));

      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow('its uploaded file was deleted');
      expect(em.nativeUpdate).not.toHaveBeenCalled();
      expect(submission).toMatchObject({
        status: GradingStatusEnum.GRADED,
        grade: 7,
      });
    });

    it('re-runs a written answer without looking for a file', async () => {
      const submission = Object.assign(failed(), {
        content: 'my answer',
        solution: { step: makeStep({ submissionType: textType }) },
      });
      fileAccess.mockRejectedValue(new Error('ENOENT'));
      await expect(service.requeueSubmission(submission, admin)).resolves.toBe(
        run,
      );
    });

    it('only re-runs autograded steps', async () => {
      const submission = failed();
      submission.solution.step.gradingType.type = GradingTypeEnum.CHECKOFF;
      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(/autograded steps/);
    });

    it('re-runs a graded submission and keeps its grade until the new run finishes', async () => {
      const submission = Object.assign(failed(), {
        status: GradingStatusEnum.GRADED,
        gradingError: null,
        grade: 7,
        feedback_html: '<p>ok</p>',
      });

      await expect(service.requeueSubmission(submission, admin)).resolves.toBe(
        run,
      );

      expect(submission).toMatchObject({
        status: GradingStatusEnum.QUEUED,
        grade: 7,
        feedback_html: '<p>ok</p>',
      });
      expect(createQueuedRun).toHaveBeenCalledWith(
        asEntityManager(em),
        submission,
        GradingRunTriggerEnum.REGRADE,
        { graderFileName: 'grader.zip', requestedByUserId: admin.id },
      );
    });

    it.each([
      GradingStatusEnum.QUEUED,
      GradingStatusEnum.RUNNING,
      GradingStatusEnum.AWAITING_REVIEW,
    ])('does not re-run a submission that is %s', async (status) => {
      const submission = Object.assign(failed(), { status });
      await expect(
        service.requeueSubmission(submission, admin),
      ).rejects.toThrow(`current status: ${status}`);
      expect(createQueuedRun).not.toHaveBeenCalled();
    });
  });

  describe('requeueSubmissions', () => {
    const graded = (id: number, status = GradingStatusEnum.GRADED) =>
      Object.assign(new Submission(), {
        id,
        content: `work-${id}.zip`,
        status,
        solution: { step: makeStep() },
      });
    const unavailable =
      'Grading is currently unavailable. Please try again later.';

    /** Which submissions the claiming update finds still graded or failed. */
    const claims = (...ids: number[]) =>
      em.execute.mockResolvedValueOnce(ids.map((id) => ({ id })));

    beforeEach(() => {
      vi.mocked(createQueuedRuns).mockImplementation((_em, submissions) =>
        Promise.resolve(
          submissions.map((s) =>
            Object.assign(new GradingRun(), { id: s.id + 100 }),
          ),
        ),
      );
    });

    it('queues them all at once and says why the others were skipped', async () => {
      const noGrader = graded(4);
      noGrader.solution.step.gradingFileName = undefined;
      // 3 is graded when loaded, but someone else re-ran it before the claim
      claims(1, 5);

      await expect(
        service.requeueSubmissions(
          [
            graded(1),
            graded(2, GradingStatusEnum.RUNNING),
            graded(3),
            noGrader,
            graded(5),
          ],
          admin,
        ),
      ).resolves.toEqual({
        requeued: 2,
        skipped: [
          {
            submissionId: 2,
            reason: expect.stringContaining('current status: RUNNING'),
          },
          {
            submissionId: 3,
            reason: expect.stringContaining('by someone else'),
          },
          {
            submissionId: 4,
            reason: 'No grading file configured for step id 3',
          },
        ],
      });
      expect(queueAddBulk).toHaveBeenCalledTimes(1);
      expect(queueAddBulk).toHaveBeenCalledWith([
        {
          name: 'grading',
          data: expect.objectContaining({
            submissionId: 1,
            runId: 101,
            content: 'work-1.zip',
            instructorCodeName: 'grader.zip',
          }),
        },
        {
          name: 'grading',
          data: expect.objectContaining({ submissionId: 5, runId: 105 }),
        },
      ]);
    });

    it('skips submissions whose uploaded file was deleted', async () => {
      fileAccess.mockRejectedValueOnce(new Error('ENOENT'));
      claims(2);
      await expect(
        service.requeueSubmissions([graded(1), graded(2)], admin),
      ).resolves.toEqual({
        requeued: 1,
        skipped: [
          {
            submissionId: 1,
            reason: expect.stringContaining('uploaded file was deleted'),
          },
        ],
      });
    });

    it('puts every submission back when the queue is down', async () => {
      claims(1, 2);
      queueAddBulk.mockRejectedValueOnce(new Error('down'));

      await expect(
        service.requeueSubmissions(
          [graded(1), graded(2, GradingStatusEnum.ERROR)],
          admin,
        ),
      ).resolves.toEqual({
        requeued: 0,
        skipped: [
          { submissionId: 1, reason: unavailable },
          { submissionId: 2, reason: unavailable },
        ],
      });
      expect(em.nativeDelete).toHaveBeenCalledWith(GradingRun, {
        id: { $in: [101, 102] },
      });
      for (const [id, status] of [
        [1, GradingStatusEnum.GRADED],
        [2, GradingStatusEnum.ERROR],
      ]) {
        expect(em.nativeUpdate).toHaveBeenCalledWith(
          Submission,
          { id },
          expect.objectContaining({ status }),
        );
      }
    });

    it('does nothing when none can be re-run', async () => {
      await expect(
        service.requeueSubmissions(
          [graded(1, GradingStatusEnum.QUEUED)],
          admin,
        ),
      ).resolves.toMatchObject({ requeued: 0 });
      expect(em.execute).not.toHaveBeenCalled();
      expect(queueAddBulk).not.toHaveBeenCalled();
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
        queuePosition: null,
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
      em.execute.mockResolvedValueOnce([{ key: 5, position: 3 }]);

      const status = await service.getGradingStatus(5, student);

      expect(status).toMatchObject({
        isFinal: false,
        grade: null,
        queueWaitMs: 30_000,
        queuePosition: 3,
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

    it('scopes students to their own published work or courses they TA', async () => {
      qb.getSingleResult.mockResolvedValue(new Submission());
      await service.getGradingStatus(5, student);
      expect(qb.where).toHaveBeenCalledWith({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          {
            ...onAlias('a', openToStudents(expect.any(Date) as Date)),
            'sol.user': student.id,
          },
        ],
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

  describe('who can open a submission', () => {
    const qb = {
      join: vi.fn(),
      where: vi.fn(),
      andWhere: vi.fn(),
      getResult: vi.fn(),
      getSingleResult: vi.fn(),
    };
    const teacher: JwtPayload = {
      id: 2,
      email: 'teacher@test.local',
      roles: [Role.TEACHER],
    };

    beforeEach(() => {
      for (const fn of [qb.join, qb.where, qb.andWhere]) {
        fn.mockReturnValue(qb);
      }
      qb.getResult.mockResolvedValue([]);
      qb.getSingleResult.mockResolvedValue(new Submission());
      em.createQueryBuilder.mockReturnValue(qb);
    });

    it('limits students to their own work on published assignments, unless they TA the course', async () => {
      await service.findOne(5, student);

      expect(qb.join).toHaveBeenCalledWith('c.memberships', 'cm', {
        user: student.id,
      });
      expect(qb.where).toHaveBeenCalledWith({
        $or: [
          { 'cm.role': 'TEACHING_ASSISTANT' },
          {
            ...onAlias('a', openToStudents(expect.any(Date) as Date)),
            'sol.user': student.id,
          },
        ],
      });
    });

    it('limits teachers to their own courses', async () => {
      await service.findOne(5, teacher);
      expect(qb.where).toHaveBeenCalledWith({ 'c.teacher': teacher.id });
    });

    it('applies the same rules when opening one submission', async () => {
      await service.findOne(5, student);

      expect(qb.where).toHaveBeenCalledWith({
        $or: [
          { 'cm.role': 'TEACHING_ASSISTANT' },
          {
            ...onAlias('a', openToStudents(expect.any(Date) as Date)),
            'sol.user': student.id,
          },
        ],
      });
      expect(qb.andWhere).toHaveBeenCalledWith({ 's.id': 5 });
    });

    it('throws NotFound when the submission is missing or not visible', async () => {
      qb.getSingleResult.mockResolvedValue(null);
      await expect(service.findOne(5, student)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    beforeEach(() => {
      vi.spyOn(service, 'findOne').mockResolvedValue(
        Object.assign(new Submission(), {
          id: 5,
          status: GradingStatusEnum.AWAITING_REVIEW,
          feedback_html: '<p>Earlier note</p>',
          solution: makeSolution({
            step: Object.assign(new Step(), { points: 10 }),
          }),
        }),
      );
    });

    it('accepts a grade of zero and keeps existing feedback when none is sent', async () => {
      const graded = await service.update(5, { grade: 0 }, admin);

      expect(graded).toMatchObject({
        grade: 0,
        feedback_html: '<p>Earlier note</p>',
        status: GradingStatusEnum.GRADED,
        gradingError: null,
      });
      expect(evaluateStepCompletion).toHaveBeenCalled();
      // The student hears about it, if they want to
      expect(notifyGradePosted).toHaveBeenCalledWith(5);
    });

    it('replaces the feedback when it is sent', async () => {
      const graded = await service.update(
        5,
        { grade: 7, feedback_html: '' },
        admin,
      );
      expect(graded.feedback_html).toBe('');
    });

    it("refuses a grade above the step's points", async () => {
      await expect(service.update(5, { grade: 11 }, admin)).rejects.toThrow(
        "Grade can't be more than 10.",
      );
      expect(evaluateStepCompletion).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('turns a failed delete into a conflict', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(new Submission());
      em.flush.mockRejectedValue(new Error('fk violation'));

      await expect(service.remove(5, admin)).rejects.toThrow(ConflictException);
    });
  });

  describe('archived course read-only', () => {
    const archivedAt = new Date('2026-12-01T00:00:00.000Z');

    it('rejects creating a submission in an archived course', async () => {
      const archivedAssignment = Object.assign(
        makeAssignment(StepProgressionModeEnum.FREE),
        { course: { id: 1, archivedAt } },
      );
      assignmentsFindOne.mockResolvedValue(archivedAssignment);

      await expect(
        service.create({ step_id: 3, content: 'answer' }, student),
      ).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('rejects grading, checkoff, deleting, and regrading in an archived course', async () => {
      const archivedStep = makeStep({
        assignment: Object.assign(
          makeAssignment(StepProgressionModeEnum.FREE),
          {
            course: { id: 1, archivedAt },
          },
        ),
      });
      const submission = Object.assign(new Submission(), {
        id: 5,
        status: GradingStatusEnum.GRADED,
        solution: makeSolution({ step: archivedStep }),
      });
      vi.spyOn(service, 'findOne').mockResolvedValue(submission);

      await expect(service.update(5, { grade: 8 }, admin)).rejects.toThrow(
        ConflictException,
      );
      await expect(
        service.checkoff(5, { approve: true }, admin),
      ).rejects.toThrow(ConflictException);
      await expect(service.remove(5, admin)).rejects.toThrow(ConflictException);
      await expect(service.regrade(5, admin)).rejects.toThrow(
        ConflictException,
      );
      const bulk = await service.requeueSubmissions([submission], admin);
      expect(bulk.requeued).toBe(0);
      expect(bulk.skipped[0].reason).toMatch(/archived/i);
    });
  });
});
