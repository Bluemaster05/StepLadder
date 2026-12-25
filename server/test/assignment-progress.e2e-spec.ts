import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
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
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../src/steps/enums/stepCompletionCriterion.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';

interface StepDetail {
  id: number;
  isComplete: boolean;
  isCurrent: boolean;
  isUnlocked: boolean;
  attempts: number;
  hasAwaitingCheckoff: boolean;
  submissions: { id: number; grade: number | null }[];
}

describe('Assignment student progress (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let types: LookupTypes;

  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let otherTeacher: Agent;

  let inProgress: User;
  let notStarted: User;
  let finished: User;
  let outsider: User;
  let taUser: User;

  let sequentialId: number;
  let freeId: number;
  let emptyId: number;
  let steps: Step[];

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    taUser = await seedUser(em, Role.STUDENT, 'ta');
    // The breakdown is ordered by last name, which here is the reverse of email order
    inProgress = await seedUser(em, Role.STUDENT, 'student-c', {
      firstName: 'Ada',
      lastName: 'Adams',
    });
    notStarted = await seedUser(em, Role.STUDENT, 'student-b', {
      firstName: 'Ben',
      lastName: 'Baker',
    });
    finished = await seedUser(em, Role.STUDENT, 'student-a', {
      firstName: 'Cal',
      lastName: 'Clark',
    });
    outsider = await seedUser(em, Role.STUDENT, 'outsider');

    const course = await seedCourse(em, teacherUser);
    await seedCourse(em, otherTeacherUser, 'Other Course');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    for (const user of [inProgress, notStarted, finished]) {
      await enroll(em, course, user);
    }

    const sequential = await seedAssignment(em, course, {
      title: 'Sequential',
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    const autograde = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.FileUpload],
    };
    const checkoff = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    steps = [
      await seedStep(em, sequential, autograde, { order: 1 }),
      await seedStep(em, sequential, checkoff, {
        order: 2,
        completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      }),
      await seedStep(em, sequential, autograde, { order: 3 }),
    ];

    // In progress: step 1 done, step 2 handed in and waiting to be checked off
    await seedSolution(em, inProgress, steps[0], {
      attempts: 1,
      isComplete: true,
    });
    const waiting = await seedSolution(em, inProgress, steps[1], {
      attempts: 1,
    });
    await seedSubmission(em, waiting, { grade: null });

    for (const step of steps) {
      await seedSolution(em, finished, step, { attempts: 1, isComplete: true });
    }

    const free = await seedAssignment(em, course, {
      title: 'Free',
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    await seedStep(em, free, autograde, { order: 1 });
    await seedStep(em, free, autograde, { order: 2 });

    const empty = await seedAssignment(em, course, { title: 'Empty' });

    sequentialId = sequential.id;
    freeId = free.id;
    emptyId = empty.id;

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, inProgress.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /api/assignments/:id/students', () => {
    it('summarizes each enrolled student, ordered by last name', async () => {
      const res = await teacher
        .get(`/api/assignments/${sequentialId}/students`)
        .expect(200);

      // The TA is a member of the course but not a student, so is left out
      expect(res.body.map((row) => row.student.id)).toEqual([
        inProgress.id,
        notStarted.id,
        finished.id,
      ]);

      expect(res.body[0]).toEqual({
        student: {
          id: inProgress.id,
          email: inProgress.email,
          firstName: 'Ada',
          lastName: 'Adams',
          role: CourseMembershipRole.STUDENT,
        },
        completedSteps: 1,
        totalSteps: 3,
        progressPercent: 33,
        pointsEarned: 10,
        gradeOverride: null,
        dueDateOverride: null,
        totalPoints: 30,
        isComplete: false,
        isStarted: true,
        currentStepOrder: 2,
        currentStepId: steps[1].id,
        hasStepAwaitingCheckoff: true,
        awaitingCheckoffStepId: steps[1].id,
      });

      expect(res.body[1]).toMatchObject({
        completedSteps: 0,
        progressPercent: 0,
        isComplete: false,
        isStarted: false,
        currentStepOrder: 1,
        currentStepId: steps[0].id,
        hasStepAwaitingCheckoff: false,
        awaitingCheckoffStepId: null,
      });

      expect(res.body[2]).toMatchObject({
        completedSteps: 3,
        progressPercent: 100,
        isComplete: true,
        currentStepOrder: null,
        currentStepId: null,
      });
    });

    it('reports zero progress when the assignment has no steps', async () => {
      const res = await teacher
        .get(`/api/assignments/${emptyId}/students`)
        .expect(200);

      expect(res.body).toHaveLength(3);
      for (const row of res.body) {
        expect(row).toMatchObject({
          completedSteps: 0,
          totalSteps: 0,
          progressPercent: 0,
          isComplete: false,
          currentStepId: null,
        });
      }
    });

    it('is open to TAs of the course', async () => {
      const res = await ta
        .get(`/api/assignments/${sequentialId}/students`)
        .expect(200);
      expect(res.body).toHaveLength(3);
    });

    it('is closed to students, other teachers and anonymous users', async () => {
      await student
        .get(`/api/assignments/${sequentialId}/students`)
        .expect(403);
      await otherTeacher
        .get(`/api/assignments/${sequentialId}/students`)
        .expect(403);
      await anonymous(app)
        .get(`/api/assignments/${sequentialId}/students`)
        .expect(401);
    });

    it('returns 404 for an assignment that does not exist', async () => {
      await teacher.get('/api/assignments/99999/students').expect(404);
      await teacher.get('/api/assignments/99999/students/1/steps').expect(404);
    });
  });

  describe('GET /api/assignments/:id/students/:studentId/steps', () => {
    it("shows a student's step-by-step progress in a sequential assignment", async () => {
      const res = await teacher
        .get(`/api/assignments/${sequentialId}/students/${inProgress.id}/steps`)
        .expect(200);

      expect(res.body).toMatchObject({
        student: { id: inProgress.id, email: inProgress.email },
        assignmentId: sequentialId,
        assignmentTitle: 'Sequential',
        stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
        totalSteps: 3,
        completedSteps: 1,
        progressPercent: 33,
        isComplete: false,
        currentStepId: steps[1].id,
        currentStepOrder: 2,
      });

      const [first, second, third] = res.body.steps as StepDetail[];
      expect(first).toMatchObject({
        id: steps[0].id,
        isComplete: true,
        isCurrent: false,
        isUnlocked: true,
        attempts: 1,
      });
      expect(second).toMatchObject({
        id: steps[1].id,
        isComplete: false,
        isCurrent: true,
        isUnlocked: true,
        hasAwaitingCheckoff: true,
      });
      expect(second.submissions).toHaveLength(1);
      expect(second.submissions[0].grade).toBeNull();
      // Step 2 is not done yet, so step 3 stays locked
      expect(third).toMatchObject({
        id: steps[2].id,
        isUnlocked: false,
        isCurrent: false,
        attempts: 0,
        submissions: [],
      });
    });

    it('locks every step after the first for a student who has not started', async () => {
      const res = await ta
        .get(`/api/assignments/${sequentialId}/students/${notStarted.id}/steps`)
        .expect(200);

      const unlocked = (res.body.steps as StepDetail[]).map(
        (s) => s.isUnlocked,
      );
      expect(unlocked).toEqual([true, false, false]);
      expect(res.body.currentStepId).toBe(steps[0].id);
    });

    it('marks a finished student complete with no current step', async () => {
      const res = await teacher
        .get(`/api/assignments/${sequentialId}/students/${finished.id}/steps`)
        .expect(200);

      expect(res.body).toMatchObject({
        isComplete: true,
        completedSteps: 3,
        progressPercent: 100,
        currentStepId: null,
        currentStepOrder: null,
      });
      expect((res.body.steps as StepDetail[]).every((s) => !s.isCurrent)).toBe(
        true,
      );
    });

    it('unlocks every step in a free assignment', async () => {
      const res = await teacher
        .get(`/api/assignments/${freeId}/students/${notStarted.id}/steps`)
        .expect(200);

      expect((res.body.steps as StepDetail[]).map((s) => s.isUnlocked)).toEqual(
        [true, true],
      );
    });

    it('serves the same data from the shorter alias route', async () => {
      const full = await teacher
        .get(`/api/assignments/${sequentialId}/students/${inProgress.id}/steps`)
        .expect(200);
      const alias = await teacher
        .get(`/api/assignments/${sequentialId}/students/${inProgress.id}`)
        .expect(200);

      expect(alias.body).toEqual(full.body);
    });

    it('returns 404 for a user who is not in the course', async () => {
      await teacher
        .get(`/api/assignments/${sequentialId}/students/${outsider.id}/steps`)
        .expect(404);
    });

    it('rejects a non-numeric student id', async () => {
      await teacher
        .get(`/api/assignments/${sequentialId}/students/abc/steps`)
        .expect(400);
    });

    it('is closed to students and other teachers', async () => {
      await student
        .get(`/api/assignments/${sequentialId}/students/${inProgress.id}/steps`)
        .expect(403);
      await otherTeacher
        .get(`/api/assignments/${sequentialId}/students/${inProgress.id}/steps`)
        .expect(403);
    });
  });
});
