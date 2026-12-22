import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, guest, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { Step } from '../src/steps/entities/step.entity';
import { Solution } from '../src/submissions/entities/solution.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';

describe('Step progress and completion (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;

  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let outsider: Agent;
  let studentUser: User;

  let sequentialId: number;
  let freeId: number;
  let hiddenId: number;
  // Sequential: read-only, autograded, read-only
  let steps: Step[];
  let freeStep: Step;
  let hiddenStep: Step;

  const complete = async (agent: Agent, stepId: number, status: number) =>
    agent
      .post(`/api/steps/${stepId}/complete`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);

    const teacherUser = await seedUser(em, Role.TEACHER);
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    const outsiderUser = await seedUser(em, Role.STUDENT, 'outsider');

    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, studentUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);

    const readOnly = {
      gradingType: types.grading[GradingTypeEnum.NONE],
      submissionType: types.submission[SubmissionTypeEnum.None],
    };
    const autograde = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.FileUpload],
    };

    const sequential = await seedAssignment(em, course, {
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    steps = [
      await seedStep(em, sequential, readOnly, { order: 1 }),
      await seedStep(em, sequential, autograde, { order: 2 }),
      await seedStep(em, sequential, readOnly, { order: 3 }),
    ];

    const free = await seedAssignment(em, course, { title: 'Free' });
    freeStep = await seedStep(em, free, readOnly, { order: 1 });
    await seedStep(em, free, autograde, { order: 2 });

    const hidden = await seedAssignment(em, course, {
      title: 'Hidden',
      visableToStudents: false,
    });
    hiddenStep = await seedStep(em, hidden, readOnly);

    sequentialId = sequential.id;
    freeId = free.id;
    hiddenId = hidden.id;

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    outsider = await loginAs(app, outsiderUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /api/steps/progress/:assignmentId', () => {
    it('starts a sequential assignment with only the first step unlocked', async () => {
      const res = await student
        .get(`/api/steps/progress/${sequentialId}`)
        .expect(200);

      expect(res.body).toMatchObject({
        totalSteps: 3,
        currentStepIndex: 0,
        isComplete: false,
        progressPercent: 0,
        nextStepId: steps[1].id,
      });
      expect(res.body.steps.map((s) => s.isUnlocked)).toEqual([
        true,
        false,
        false,
      ]);
      expect(res.body.steps[0]).toMatchObject({
        stepId: steps[0].id,
        order: 1,
        isComplete: false,
        attemptsMade: 0,
        submissionStatus: 'IN_PROGRESS',
        gradingStatus: null,
        grade: null,
        attempts: [],
      });
    });

    it('unlocks every step in a free assignment', async () => {
      const res = await student
        .get(`/api/steps/progress/${freeId}`)
        .expect(200);
      expect(res.body.steps.map((s) => s.isUnlocked)).toEqual([true, true]);
    });

    it('hides unpublished assignments from students but not the teacher', async () => {
      await student.get(`/api/steps/progress/${hiddenId}`).expect(404);
      await teacher.get(`/api/steps/progress/${hiddenId}`).expect(200);
    });

    it('returns 404 to students outside the course', async () => {
      await outsider.get(`/api/steps/progress/${sequentialId}`).expect(404);
    });

    it('requires authentication', async () => {
      await anonymous(app)
        .get(`/api/steps/progress/${sequentialId}`)
        .expect(401);
    });

    it('rejects a non-numeric assignment id', async () => {
      await student.get('/api/steps/progress/abc').expect(400);
    });
  });

  describe('POST /api/steps/:id/complete', () => {
    it('will not complete a step before the earlier ones in a sequential assignment', async () => {
      await complete(student, steps[2].id, 409);
    });

    it('will not complete a step that needs a submission', async () => {
      await complete(student, steps[1].id, 409);
    });

    it('completes a read-only step and unlocks the next one', async () => {
      const res = await complete(student, steps[0].id, 201);
      expect(res.body).toEqual({ success: true, isComplete: true });

      const progress = await student
        .get(`/api/steps/progress/${sequentialId}`)
        .expect(200);
      expect(progress.body).toMatchObject({
        currentStepIndex: 1,
        progressPercent: 33,
        nextStepId: steps[2].id,
      });
      expect(progress.body.steps[0]).toMatchObject({
        isComplete: true,
        attemptsMade: 1,
      });
      expect(progress.body.steps.map((s) => s.isUnlocked)).toEqual([
        true,
        true,
        false,
      ]);
    });

    it('is safe to repeat', async () => {
      await complete(student, steps[0].id, 201);

      const solutions = await em.fork().find(Solution, {
        step: steps[0].id,
        user: studentUser.id,
      });
      expect(solutions).toHaveLength(1);
      expect(solutions[0].isComplete).toBe(true);
    });

    it('completes a step in a free assignment without any order', async () => {
      await complete(student, freeStep.id, 201);
    });

    it('only lets enrolled students complete steps', async () => {
      // The teacher passes the course check but is not a student in the course
      await complete(teacher, steps[0].id, 403);
      // TAs are members, but not with the student role
      await complete(ta, steps[0].id, 403);
      await complete(outsider, steps[0].id, 403);
    });

    it('returns 404 for a step in an unpublished assignment', async () => {
      await complete(student, hiddenStep.id, 404);
    });

    it('returns 404 for a step that does not exist', async () => {
      await complete(student, 99999, 404);
    });

    it('requires authentication', async () => {
      await complete(await guest(app), steps[0].id, 401);
    });
  });

  describe('attempt reporting', () => {
    let submission: Submission;

    beforeAll(async () => {
      const fork = em.fork();
      const solution = await seedSolution(
        fork,
        fork.getReference(User, studentUser.id),
        fork.getReference(Step, steps[1].id),
        { attempts: 1 },
      );
      submission = await seedSubmission(fork, solution, {
        status: GradingStatusEnum.ERROR,
        grade: null,
      });
      await fork.nativeUpdate(Submission, submission.id, {
        gradingError: 'Grader crashed',
      });
    });

    const stepTwo = async () => {
      const res = await student
        .get(`/api/steps/progress/${sequentialId}`)
        .expect(200);
      return res.body.steps[1];
    };

    it('keeps the step open after a grading failure and shows the error', async () => {
      const entry = await stepTwo();
      expect(entry).toMatchObject({
        submissionStatus: 'IN_PROGRESS',
        gradingStatus: GradingStatusEnum.ERROR,
        grade: null,
        attemptsMade: 1,
      });
      expect(entry.attempts).toHaveLength(1);
      expect(entry.attempts[0]).toMatchObject({
        id: submission.id,
        attemptNumber: 1,
        status: 'SUBMITTED_FOR_REVIEW',
        gradingError: 'Grader crashed',
      });
    });

    it('reports an ungraded attempt as waiting for review', async () => {
      await em.fork().nativeUpdate(Submission, submission.id, {
        status: GradingStatusEnum.AWAITING_REVIEW,
        gradingError: null,
      });

      const entry = await stepTwo();
      expect(entry.submissionStatus).toBe('SUBMITTED_FOR_REVIEW');
      expect(entry.attempts[0].gradingError).toBeNull();
    });

    it('reports the latest grade once graded', async () => {
      await em.fork().nativeUpdate(Submission, submission.id, {
        status: GradingStatusEnum.GRADED,
        grade: 8,
      });

      const entry = await stepTwo();
      expect(entry).toMatchObject({
        submissionStatus: 'GRADED',
        gradingStatus: GradingStatusEnum.GRADED,
        grade: 8,
      });
      expect(entry.attempts[0].status).toBe('GRADED');
    });

    it('marks the assignment complete once every step is done', async () => {
      // The seeded steps need full points before the next one unlocks
      await em
        .fork()
        .nativeUpdate(Submission, submission.id, { grade: steps[1].points });
      await em
        .fork()
        .nativeUpdate(
          Solution,
          { step: steps[1].id, user: studentUser.id },
          { isComplete: true },
        );
      await complete(student, steps[2].id, 201);

      const res = await student
        .get(`/api/steps/progress/${sequentialId}`)
        .expect(200);
      expect(res.body).toMatchObject({
        isComplete: true,
        progressPercent: 100,
        currentStepIndex: 2,
        nextStepId: null,
      });
    });
  });
});
