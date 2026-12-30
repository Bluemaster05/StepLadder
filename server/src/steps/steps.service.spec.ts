import { ContentFormatEnum } from '../common/content/contentFormat';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { StepsService } from './steps.service';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { SubmissionTypeService } from '../submission-type/submission-type.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { StepsGradingStorageService } from './steps-grading-storage.service';
import { GraderConfigsService } from '../grader-configs/grader-configs.service';
import { Step } from './entities/step.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GradingType } from '../grading-type/entities/grading-type.entity';
import { SubmissionType } from '../submission-type/entities/submission-type.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { StepProgressionModeEnum } from './enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from './enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from './enums/stepContentType.enum';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';
import type { GraderImageBuildsService } from '../grader-images/grader-image-builds.service';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';
import { stub } from '../test-utils/stub';

vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: <T extends object>(entity: T) => ({
      assign: (data: Partial<T>) => Object.assign(entity, data),
      toObject: () => ({ ...entity }),
    }),
  };
});

describe('StepsService', () => {
  const teacher: JwtPayload = {
    id: 2,
    email: 't@test.local',
    roles: [Role.TEACHER],
  };
  const student: JwtPayload = {
    id: 7,
    email: 's@test.local',
    roles: [Role.STUDENT],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'a@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };

  const gradingTypes = {
    autograde: Object.assign(new GradingType(), {
      id: 1,
      type: GradingTypeEnum.AUTOGRADE,
    }),
    checkoff: Object.assign(new GradingType(), {
      id: 2,
      type: GradingTypeEnum.CHECKOFF,
    }),
    none: Object.assign(new GradingType(), {
      id: 3,
      type: GradingTypeEnum.NONE,
    }),
  };
  const fileUpload = Object.assign(new SubmissionType(), {
    id: 1,
    type: SubmissionTypeEnum.FileUpload,
  });
  const noSubmission = Object.assign(new SubmissionType(), {
    id: 4,
    type: SubmissionTypeEnum.None,
  });

  let em: ReturnType<typeof createMockEntityManager> & {
    populate: ReturnType<typeof vi.fn>;
  };
  let gradingTypeFindOne: ReturnType<typeof vi.fn>;
  let assignmentsFindOne: ReturnType<typeof vi.fn>;
  let isCourseStaff: ReturnType<typeof vi.fn>;
  let saveFile: ReturnType<typeof vi.fn>;
  let removeFile: ReturnType<typeof vi.fn>;
  let resolveForStep: ReturnType<typeof vi.fn>;
  let queueForStep: ReturnType<typeof vi.fn>;
  let service: StepsService;
  let queueScan: ReturnType<typeof vi.fn>;

  const file = stub<Express.Multer.File>({ buffer: Buffer.from('zip') });

  const makeAssignment = (mode = StepProgressionModeEnum.FREE) =>
    Object.assign(new Assignment(), {
      id: 4,
      stepProgressionMode: mode,
      course: Object.assign(new Course(), { id: 9, teacher: { id: 2 } }),
    });

  const makeStep = (overrides: Partial<Step> = {}): Step =>
    Object.assign(new Step(), {
      id: 30,
      order: 1,
      points: 10,
      gradingType: gradingTypes.checkoff,
      submissionType: fileUpload,
      assignment: makeAssignment(),
      ...overrides,
    });

  const makeSubmission = (overrides: Partial<Submission> = {}): Submission =>
    Object.assign(new Submission(), {
      id: 1,
      grade: null,
      status: GradingStatusEnum.AWAITING_REVIEW,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      ...overrides,
    });

  const solution = (overrides: Partial<Solution> = {}) =>
    Object.assign(new Solution(), {
      attempts: 1,
      isComplete: false,
      ...overrides,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    em = Object.assign(createMockEntityManager(), {
      populate: vi.fn((entity: unknown) => Promise.resolve(entity)),
    });
    gradingTypeFindOne = vi.fn().mockResolvedValue(gradingTypes.checkoff);
    assignmentsFindOne = vi.fn().mockResolvedValue(makeAssignment());
    isCourseStaff = vi.fn().mockResolvedValue(false);
    removeFile = vi.fn().mockResolvedValue(undefined);
    saveFile = vi.fn().mockResolvedValue('30_123.zip');
    resolveForStep = vi.fn().mockResolvedValue({ id: 5 });
    queueForStep = vi.fn().mockResolvedValue(undefined);

    queueScan = vi.fn();
    service = new StepsService(
      asEntityManager(em),
      stub<GradingTypeService>({ findOne: gradingTypeFindOne }),
      stub<SubmissionTypeService>({
        findOne: vi.fn().mockResolvedValue(fileUpload),
        findAll: vi.fn().mockResolvedValue([fileUpload, noSubmission]),
      }),
      stub<AssignmentsService>({
        findOne: assignmentsFindOne,
        isCourseStaff,
      }),
      stub<StepsGradingStorageService>({ saveFile, removeFile }),
      stub<GraderConfigsService>({ resolveForStep }),
      stub<GraderImageBuildsService>({ queueForStep }),
      stub<SimilarityQueueService>({ queueScan }),
    );
  });

  describe('create', () => {
    const base = {
      points: 10,
      grading_type_id: 2,
      submission_type_id: 1,
      assignment_id: 4,
      title: 'Step',
    };
    let reload: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      reload = vi
        .spyOn(service, 'findOne')
        .mockImplementation((id: number) => Promise.resolve(makeStep({ id })));
    });

    it('puts a new step after the last one and fills in defaults', async () => {
      em.find.mockResolvedValue([makeStep({ order: 4 })]);

      await service.create(base, teacher);

      expect(em.find).toHaveBeenCalledWith(
        Step,
        { assignment: { id: 4 } },
        { orderBy: { order: 'DESC' }, limit: 1 },
      );
      const created = em.create.mock.calls.find(([e]) => e === Step)?.[1];
      expect(created).toMatchObject({
        order: 5,
        max_attempts: null,
        unlockedAttempts: null,
        completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
        contentType: StepContentTypeEnum.RICH_TEXT,
        graderConfig: null,
      });
      expect(resolveForStep).not.toHaveBeenCalled();
      expect(reload).toHaveBeenCalled();
    });

    it('defaults to no submission when no submission type is given', async () => {
      em.find.mockResolvedValue([]);

      await service.create({ ...base, submission_type_id: undefined }, teacher);

      const created = em.create.mock.calls.find(([e]) => e === Step)?.[1];
      expect(created).toMatchObject({ submissionType: noSubmission });
    });

    it('makes the first step order 1', async () => {
      await service.create(base, teacher);
      expect(em.create.mock.calls.find(([e]) => e === Step)?.[1]).toMatchObject(
        {
          order: 1,
        },
      );
    });

    it('keeps an explicit order without looking up the others', async () => {
      await service.create({ ...base, order: 3 }, teacher);
      expect(em.find).not.toHaveBeenCalled();
    });

    it('saves the grader file and resolves the config against the course teacher', async () => {
      gradingTypeFindOne.mockResolvedValue(gradingTypes.autograde);

      await service.create({ ...base, grader_config_id: 5 }, teacher, file);

      expect(resolveForStep).toHaveBeenCalledWith(5, 2);
      expect(saveFile).toHaveBeenCalledWith(file, undefined);
      const step = em.persist.mock.calls[0][0];
      expect(step).toMatchObject({
        gradingFileName: '30_123.zip',
        graderConfig: { id: 5 },
      });
      expect(em.flush).toHaveBeenCalledTimes(2);
    });

    it('requires a file for autograded steps', async () => {
      gradingTypeFindOne.mockResolvedValue(gradingTypes.autograde);
      await expect(service.create(base, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.persist).not.toHaveBeenCalled();
    });

    it('rejects a file for steps that are not autograded', async () => {
      await expect(service.create(base, teacher, file)).rejects.toThrow(
        'Only autograde steps can have an autograde file uploaded',
      );
    });

    // No settings row in the mock, so the platform defaults (500 MB) apply
    it('stores an upload limit within the platform maximum', async () => {
      await service.create({ ...base, max_upload_mb: 500 }, teacher);
      expect(em.create.mock.calls.find(([e]) => e === Step)?.[1]).toMatchObject(
        {
          maxUploadMb: 500,
        },
      );
    });

    it('leaves the upload limit to the entity default when none is given', async () => {
      await service.create(base, teacher);
      expect(
        em.create.mock.calls.find(([e]) => e === Step)?.[1],
      ).not.toHaveProperty('maxUploadMb');
    });

    it('refuses an upload limit over the platform maximum', async () => {
      await expect(
        service.create({ ...base, max_upload_mb: 501 }, teacher),
      ).rejects.toThrow(
        new BadRequestException(
          'Upload limit can be at most 500 MB (the platform maximum)',
        ),
      );
      expect(em.persist).not.toHaveBeenCalledWith(
        expect.objectContaining({ points: 10 }),
      );
    });
  });

  describe('update', () => {
    let step: Step;

    beforeEach(() => {
      step = makeStep();
      vi.spyOn(service, 'findOne').mockResolvedValue(step);
    });

    it('switches to autograding using the grader file already stored', async () => {
      step.gradingFileName = 'old.zip';
      gradingTypeFindOne.mockResolvedValue(gradingTypes.autograde);

      await service.update(30, { grading_type_id: 1 }, teacher);

      expect(step.gradingType).toBe(gradingTypes.autograde);
      expect(saveFile).not.toHaveBeenCalled();
    });

    it('will not switch to autograding with no grader file at all', async () => {
      gradingTypeFindOne.mockResolvedValue(gradingTypes.autograde);
      await expect(
        service.update(30, { grading_type_id: 1 }, teacher),
      ).rejects.toThrow('Autograde steps require an autograde file');
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('rejects a file when switching away from autograding', async () => {
      await expect(
        service.update(30, { grading_type_id: 2 }, teacher, file),
      ).rejects.toThrow('Only autograde steps can have an autograde file');
    });

    it('changes the upload limit, held to the platform maximum', async () => {
      em.findOne.mockResolvedValue({ id: 1, maxUploadMb: 100 });

      await service.update(30, { max_upload_mb: 80 }, teacher);
      expect(step.maxUploadMb).toBe(80);

      await expect(
        service.update(30, { max_upload_mb: 101 }, teacher),
      ).rejects.toThrow(
        'Upload limit can be at most 100 MB (the platform maximum)',
      );
      expect(step.maxUploadMb).toBe(80);
    });

    it('maps the snake_case fields onto the entity and sets the title', async () => {
      await service.update(
        30,
        {
          points: 20,
          completion_criterion: StepCompletionCriterionEnum.ATTEMPT_THRESHOLD,
          unlocked_attempts: 3,
          content_type: StepContentTypeEnum.HTML,
          title: 'Updated Step Title',
          submission_type_id: 1,
        },
        teacher,
      );

      expect(step).toMatchObject({
        title: 'Updated Step Title',
        points: 20,
        completionCriterion: StepCompletionCriterionEnum.ATTEMPT_THRESHOLD,
        unlockedAttempts: 3,
        contentType: StepContentTypeEnum.HTML,
        submissionType: fileUpload,
      });
      expect(step).not.toHaveProperty('completion_criterion');
    });

    it('moves the step after checking the new assignment', async () => {
      const target = Object.assign(makeAssignment(), { id: 8 });
      assignmentsFindOne.mockResolvedValue(target);

      await service.update(30, { assignment_id: 8 }, teacher);

      expect(assignmentsFindOne).toHaveBeenCalledWith(8, teacher);
      expect(step.assignment).toBe(target);
    });

    it('can clear the grader config', async () => {
      resolveForStep.mockResolvedValue(null);

      await service.update(30, { grader_config_id: null }, teacher);

      expect(em.populate).toHaveBeenCalledWith(step, ['assignment.course']);
      expect(resolveForStep).toHaveBeenCalledWith(null, 2);
      expect(step.graderConfig).toBeNull();
    });

    it('stores a replacement grader file', async () => {
      step.gradingType = gradingTypes.autograde;
      step.gradingFileName = 'old.zip';

      await service.update(30, {}, teacher, file);

      expect(saveFile).toHaveBeenCalledWith(file, 30);
      expect(step.gradingFileName).toBe('30_123.zip');
      expect(removeFile).toHaveBeenCalledWith('old.zip');
    });

    it('keeps the replaced grader file while another step uses it', async () => {
      step.gradingType = gradingTypes.autograde;
      step.gradingFileName = 'shared.zip';
      em.count.mockResolvedValue(1);

      await service.update(30, {}, teacher, file);

      expect(removeFile).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('gives TAs every step, unpublished or not, with grading notes', async () => {
      em.count.mockResolvedValue(1);
      const steps = [
        makeStep({
          gradingNotes: 'Check naming',
          gradingNotesFormat: ContentFormatEnum.PLAIN_TEXT,
        }),
      ];
      em.find.mockResolvedValue(steps);

      await expect(service.findAll(student, 4)).resolves.toEqual([
        expect.objectContaining({
          id: 30,
          gradingNotes: 'Check naming',
          gradingNotesFormat: ContentFormatEnum.PLAIN_TEXT,
        }),
      ]);
      expect(em.count).toHaveBeenCalledWith(CourseMembership, {
        course: expect.objectContaining({ id: 9 }),
        user: student.id,
        role: 'TEACHING_ASSISTANT',
      });
      expect(em.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('grading notes', () => {
    const DOC = '{"type":"doc","content":[]}';

    it('saves sanitized notes on create', async () => {
      vi.spyOn(service, 'findOne').mockImplementation((id: number) =>
        Promise.resolve(makeStep({ id })),
      );
      em.find.mockResolvedValue([]);

      await service.create(
        {
          assignment_id: 4,
          grading_type_id: 2,
          submission_type_id: 1,
          grading_notes_format: ContentFormatEnum.HTML,
          grading_notes: '<p>Look</p><script>x()</script>',
        },
        teacher,
      );

      expect(em.create).toHaveBeenCalledWith(
        Step,
        expect.objectContaining({
          gradingNotesFormat: ContentFormatEnum.HTML,
          gradingNotes: '<p>Look</p>',
        }),
      );
    });

    it('leaves the notes alone when an update does not send them', async () => {
      const step = makeStep({
        gradingNotes: DOC,
        gradingNotesFormat: ContentFormatEnum.RICH_TEXT,
      });
      vi.spyOn(service, 'findOne').mockResolvedValue(step);

      const result = await service.update(30, { points: 5 }, teacher);

      expect(step.gradingNotes).toBe(DOC);
      expect(result).toMatchObject({ points: 5, gradingNotes: DOC });
    });

    it('rejects rich text notes that are not a TipTap doc', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(makeStep());

      await expect(
        service.update(
          30,
          {
            grading_notes_format: ContentFormatEnum.RICH_TEXT,
            grading_notes: 'words',
          },
          teacher,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('adds the notes to a single step only for course staff', async () => {
      const step = makeStep({ gradingNotes: 'Secret' });
      vi.spyOn(service, 'findOne').mockResolvedValue(step);

      isCourseStaff.mockResolvedValue(false);
      await expect(service.findOneForUser(30, student)).resolves.toBe(step);

      isCourseStaff.mockResolvedValue(true);
      await expect(service.findOneForUser(30, teacher)).resolves.toMatchObject({
        id: 30,
        gradingNotes: 'Secret',
      });
    });
  });

  describe('getStepProgress', () => {
    it('keeps a step locked until every earlier step is complete, not just the one before', async () => {
      assignmentsFindOne.mockResolvedValue(
        makeAssignment(StepProgressionModeEnum.SEQUENTIAL),
      );
      const steps = [
        makeStep({ id: 1, order: 1 }),
        makeStep({ id: 2, order: 2 }),
        makeStep({ id: 3, order: 3 }),
      ];
      // Step 2 was completed out of order (e.g. checked off by a TA); step 1 is not done
      em.find
        .mockResolvedValueOnce(steps)
        .mockResolvedValueOnce([
          solution({ step: steps[1], isComplete: true }),
        ]);

      const progress = await service.getStepProgress(student, 4);

      expect(progress.steps.map((s) => s.isUnlocked)).toEqual([
        true,
        false,
        false,
      ]);
      expect(progress.currentStepIndex).toBe(0);
      expect(progress.nextStepId).toBe(2);
    });

    it('reports no current step past the end once everything is complete', async () => {
      const steps = [makeStep({ id: 1 }), makeStep({ id: 2 })];
      em.find
        .mockResolvedValueOnce(steps)
        .mockResolvedValueOnce(
          steps.map((step) => solution({ step, isComplete: true })),
        );

      const progress = await service.getStepProgress(student, 4);

      expect(progress).toMatchObject({
        isComplete: true,
        currentStepIndex: 1,
        nextStepId: null,
        progressPercent: 100,
      });
    });

    it('reports zero progress for an assignment with no steps', async () => {
      em.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      await expect(service.getStepProgress(student, 4)).resolves.toMatchObject({
        totalSteps: 0,
        currentStepIndex: 0,
        progressPercent: 0,
        nextStepId: null,
      });
    });

    it('keeps grade as the highest of all attempts when a student reattempts and new attempt is awaiting review', async () => {
      const step = makeStep({ id: 1, points: 10 });
      const sub1 = makeSubmission({
        id: 101,
        grade: 6,
        status: GradingStatusEnum.GRADED,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      });
      const sub2 = makeSubmission({
        id: 102,
        grade: null,
        status: GradingStatusEnum.AWAITING_REVIEW,
        createdAt: new Date('2026-01-01T11:00:00Z'),
      });
      const sol = solution({
        step,
        attempts: 2,
        isComplete: true,
      });
      Object.assign(sol, { submissions: [sub1, sub2] });

      em.find.mockResolvedValueOnce([step]).mockResolvedValueOnce([sol]);

      const progress = await service.getStepProgress(student, 4);

      expect(progress.steps[0].grade).toBe(6);
      expect(progress.steps[0].submissionStatus).toBe('SUBMITTED_FOR_REVIEW');
    });

    it('updates grade to the highest attempt when new attempt is graded higher', async () => {
      const step = makeStep({ id: 1, points: 10 });
      const sub1 = makeSubmission({
        id: 101,
        grade: 6,
        status: GradingStatusEnum.GRADED,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      });
      const sub2 = makeSubmission({
        id: 102,
        grade: 9,
        status: GradingStatusEnum.GRADED,
        createdAt: new Date('2026-01-01T11:00:00Z'),
      });
      const sol = solution({
        step,
        attempts: 2,
        isComplete: true,
      });
      Object.assign(sol, { submissions: [sub1, sub2] });

      em.find.mockResolvedValueOnce([step]).mockResolvedValueOnce([sol]);

      const progress = await service.getStepProgress(student, 4);

      expect(progress.steps[0].grade).toBe(9);
      expect(progress.steps[0].submissionStatus).toBe('GRADED');
    });

    it('preserves higher prior grade when new attempt is graded lower', async () => {
      const step = makeStep({ id: 1, points: 10 });
      const sub1 = makeSubmission({
        id: 101,
        grade: 8,
        status: GradingStatusEnum.GRADED,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      });
      const sub2 = makeSubmission({
        id: 102,
        grade: 4,
        status: GradingStatusEnum.GRADED,
        createdAt: new Date('2026-01-01T11:00:00Z'),
      });
      const sol = solution({
        step,
        attempts: 2,
        isComplete: true,
      });
      Object.assign(sol, { submissions: [sub1, sub2] });

      em.find.mockResolvedValueOnce([step]).mockResolvedValueOnce([sol]);

      const progress = await service.getStepProgress(student, 4);

      expect(progress.steps[0].grade).toBe(8);
      expect(progress.steps[0].submissionStatus).toBe('GRADED');
    });
  });

  describe('isStepUnlocked', () => {
    const sequential = makeAssignment(StepProgressionModeEnum.SEQUENTIAL);
    const steps = [
      makeStep({ id: 1 }),
      makeStep({ id: 2 }),
      makeStep({ id: 3 }),
    ];

    it('unlocks everything in a free assignment', async () => {
      await expect(
        service.isStepUnlocked(student, steps[2], makeAssignment()),
      ).resolves.toBe(true);
    });

    it('unlocks the first step, and a step that is no longer in the list', async () => {
      em.find.mockImplementation((entity: unknown) =>
        Promise.resolve(entity === Step ? steps : []),
      );
      await expect(
        service.isStepUnlocked(student, steps[0], sequential),
      ).resolves.toBe(true);
      await expect(
        service.isStepUnlocked(student, makeStep({ id: 99 }), sequential),
      ).resolves.toBe(true);
    });

    it('stays locked until every earlier step is complete', async () => {
      em.find
        .mockResolvedValueOnce(steps)
        .mockResolvedValueOnce([
          solution({ step: steps[0], isComplete: true }),
        ]);
      await expect(
        service.isStepUnlocked(student, steps[2], sequential),
      ).resolves.toBe(false);

      em.find
        .mockResolvedValueOnce(steps)
        .mockResolvedValueOnce([
          solution({ step: steps[0], isComplete: true }),
          solution({ step: steps[1], isComplete: true }),
        ]);
      await expect(
        service.isStepUnlocked(student, steps[2], sequential),
      ).resolves.toBe(true);
    });
  });

  describe('completeStep', () => {
    const readOnly = () =>
      makeStep({
        gradingType: gradingTypes.none,
        submissionType: noSubmission,
      });

    it('lets a platform admin complete a step without being enrolled', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(readOnly());
      em.findOneOrFail.mockResolvedValue({ id: admin.id });

      await expect(service.completeStep(30, admin)).resolves.toEqual({
        success: true,
        isComplete: true,
      });
      expect(em.create).toHaveBeenCalledWith(
        Solution,
        expect.objectContaining({ attempts: 1, isComplete: true }),
      );
    });

    it('does not let a teacher who is also an admin complete steps without being enrolled', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(readOnly());
      const teacherAdmin: JwtPayload = {
        id: 4,
        email: 'ta@test.local',
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      };
      await expect(service.completeStep(30, teacherAdmin)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('treats a step with no submission type as read-only even when it is graded', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(
        makeStep({ submissionType: noSubmission }),
      );
      em.count.mockResolvedValue(1);
      const existing = solution();
      em.findOne.mockResolvedValue(existing);

      await service.completeStep(30, student);

      expect(existing.isComplete).toBe(true);
      expect(em.create).not.toHaveBeenCalled();
    });

    describe('when the assignment is closed', () => {
      beforeEach(() => {
        const step = readOnly();
        step.assignment = Object.assign(new Assignment(), { isClosed: true });
        vi.spyOn(service, 'findOne').mockResolvedValue(step);
        em.count.mockResolvedValue(1);
      });

      it('refuses to complete a step', async () => {
        em.findOne.mockResolvedValue(null);
        await expect(service.completeStep(30, student)).rejects.toThrow(
          ConflictException,
        );
        expect(em.create).not.toHaveBeenCalled();
      });

      it('still confirms a step that was completed before', async () => {
        em.findOne.mockResolvedValue(solution({ isComplete: true }));
        await expect(service.completeStep(30, student)).resolves.toEqual({
          success: true,
          isComplete: true,
        });
      });
    });

    describe('on a step that takes a submission', () => {
      const withGrades = (...grades: (number | null)[]) => {
        const submissions = grades.map((grade) => makeSubmission({ grade }));
        const existing = solution({ attempts: grades.length });
        existing.submissions = Object.assign(submissions);
        em.findOne.mockResolvedValue(existing);
        em.count.mockResolvedValue(1);
        return submissions;
      };

      it('never grades a waiting attempt, even when an earlier one was graded', async () => {
        vi.spyOn(service, 'findOne').mockResolvedValue(
          makeStep({
            completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
          }),
        );
        const submissions = withGrades(2, null);

        await expect(service.completeStep(30, student)).rejects.toThrow(
          ConflictException,
        );
        expect(submissions[1].grade).toBeNull();
        expect(em.flush).not.toHaveBeenCalled();
      });

      it('accepts a step the student has finished, leaving grades alone', async () => {
        vi.spyOn(service, 'findOne').mockResolvedValue(
          makeStep({
            completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
          }),
        );
        const submissions = withGrades(10, null);

        await expect(service.completeStep(30, student)).resolves.toMatchObject({
          isComplete: true,
        });
        expect(submissions[1].grade).toBeNull();
      });
    });

    it('refuses users who are not enrolled students', async () => {
      vi.spyOn(service, 'findOne').mockResolvedValue(readOnly());
      await expect(service.completeStep(30, teacher)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  it('turns a failed delete into a conflict', async () => {
    vi.spyOn(service, 'findOne').mockResolvedValue(makeStep());
    em.flush.mockRejectedValue(new Error('fk violation'));
    await expect(service.remove(30, teacher)).rejects.toThrow(
      ConflictException,
    );
  });

  describe('archived course read-only', () => {
    const archivedAt = new Date('2026-12-01T00:00:00.000Z');

    it('rejects creating, updating, completing, or deleting a step in an archived course', async () => {
      const archivedAssignment = makeAssignment();
      archivedAssignment.course.archivedAt = archivedAt;
      assignmentsFindOne.mockResolvedValue(archivedAssignment);

      await expect(
        service.create({ assignment_id: 4, title: 'Step' }, teacher),
      ).rejects.toThrow(ConflictException);

      const step = makeStep({ assignment: archivedAssignment });
      vi.spyOn(service, 'findOne').mockResolvedValue(step);

      await expect(
        service.update(30, { title: 'Edited' }, teacher),
      ).rejects.toThrow(ConflictException);
      await expect(service.completeStep(30, student)).rejects.toThrow(
        ConflictException,
      );
      await expect(service.remove(30, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });
  });
});
