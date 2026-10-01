import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, guest, loginAs } from './helpers/auth';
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
import { StepCompletionCriterionEnum } from '../src/steps/enums/stepCompletionCriterion.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';

describe('Submission grading and check-off (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;

  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let classmate: Agent;
  let otherTeacher: Agent;

  let studentUser: User;
  let classmateUser: User;
  let otherCourseId: number;

  let checkoffStep: Step;
  let fullPointsStep: Step;
  let thresholdStep: Step;
  let autogradeStep: Step;

  const isComplete = async (step: Step, user: User) => {
    const solution = await em
      .fork()
      .findOneOrFail(Solution, { step: step.id, user: user.id });
    return solution.isComplete;
  };

  // A fresh ungraded submission so each test starts from the same state
  const submit = async (
    step: Step,
    user: User,
    status = GradingStatusEnum.AWAITING_REVIEW,
  ) => {
    const fork = em.fork();
    const existing = await fork.findOne(Solution, {
      step: step.id,
      user: user.id,
    });
    const solution =
      existing ??
      (await seedSolution(
        fork,
        fork.getReference(User, user.id),
        fork.getReference(Step, step.id),
      ));
    solution.attempts += 1;
    return seedSubmission(fork, solution, { status, grade: null });
  };

  const checkoff = async (
    agent: Agent,
    submissionId: number,
    body: object,
    status: number,
  ) =>
    agent
      .post(`/api/submissions/checkoff/${submissionId}`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  // feedback_html is required in practice (no @IsOptional), so it is sent by default
  const grade = async (
    agent: Agent,
    submissionId: number,
    body: object,
    status: number,
    query = '',
  ) =>
    agent
      .patch(`/api/submissions/${submissionId}${query}`)
      .set('X-CSRF-Token', await csrf(agent))
      .send({ feedback_html: '', ...body })
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    classmateUser = await seedUser(em, Role.STUDENT, 'classmate');

    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    await enroll(em, course, classmateUser);

    // The classmate is also a TA, but in someone else's course
    const otherCourse = await seedCourse(em, otherTeacherUser, 'Other Course');
    await enroll(
      em,
      otherCourse,
      classmateUser,
      CourseMembershipRole.TEACHING_ASSISTANT,
    );
    otherCourseId = otherCourse.id;

    const assignment = await seedAssignment(em, course);
    const manual = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    checkoffStep = await seedStep(em, assignment, manual, {
      order: 1,
      points: 5,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
    fullPointsStep = await seedStep(em, assignment, manual, {
      order: 2,
      points: 10,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });
    thresholdStep = await seedStep(em, assignment, manual, {
      order: 3,
      completionCriterion: StepCompletionCriterionEnum.ATTEMPT_THRESHOLD,
      unlockedAttempts: 2,
    });
    autogradeStep = await seedStep(
      em,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[SubmissionTypeEnum.FileUpload],
      },
      { order: 4, gradingFileName: 'grader.zip' },
    );

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    classmate = await loginAs(app, classmateUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('POST /api/submissions/checkoff/:submissionId', () => {
    it('approves with full points and completes the step', async () => {
      const submission = await submit(checkoffStep, studentUser);

      const res = await checkoff(
        ta,
        submission.id,
        { approve: true, feedback_html: '<p>Nice</p>' },
        201,
      );

      expect(res.body).toMatchObject({
        id: submission.id,
        grade: 5,
        feedback_html: '<p>Nice</p>',
        status: GradingStatusEnum.GRADED,
      });
      expect(await isComplete(checkoffStep, studentUser)).toBe(true);
    });

    it('un-approving clears the grade and reopens the step', async () => {
      const submission = await em.fork().findOneOrFail(Submission, {
        solution: { step: checkoffStep.id, user: studentUser.id },
      });

      const res = await checkoff(
        teacher,
        submission.id,
        { approve: false },
        201,
      );

      expect(res.body).toMatchObject({
        grade: null,
        feedback_html: '',
        status: GradingStatusEnum.AWAITING_REVIEW,
      });
      expect(await isComplete(checkoffStep, studentUser)).toBe(false);
    });

    it('refuses steps that are not checked off by hand', async () => {
      const submission = await submit(
        autogradeStep,
        studentUser,
        GradingStatusEnum.ERROR,
      );
      await checkoff(teacher, submission.id, { approve: true }, 409);
    });

    it('requires the approve flag', async () => {
      const submission = await submit(checkoffStep, classmateUser);
      await checkoff(teacher, submission.id, {}, 400);
      await checkoff(teacher, submission.id, { approve: 'yes' }, 400);
    });

    it('is only for staff of the course', async () => {
      const submission = await submit(checkoffStep, classmateUser);
      await checkoff(student, submission.id, { approve: true }, 403);
      await checkoff(classmate, submission.id, { approve: true }, 403);
      await checkoff(otherTeacher, submission.id, { approve: true }, 403);
      await checkoff(await guest(app), submission.id, { approve: true }, 401);
      expect(await isComplete(checkoffStep, classmateUser)).toBe(false);
    });

    it('refuses a submission that does not exist', async () => {
      await checkoff(teacher, 99999, { approve: true }, 403);
    });
  });

  describe('PATCH /api/submissions/:id completion rules', () => {
    it('completes a full-points step only on a perfect score', async () => {
      const partial = await submit(fullPointsStep, studentUser);
      const res = await grade(ta, partial.id, { grade: 7 }, 200);
      expect(res.body).toMatchObject({
        grade: 7,
        status: GradingStatusEnum.GRADED,
        gradingError: null,
      });
      expect(await isComplete(fullPointsStep, studentUser)).toBe(false);

      const perfect = await submit(fullPointsStep, studentUser);
      await grade(
        ta,
        perfect.id,
        { grade: 10, feedback_html: '<p>Done</p>' },
        200,
      );
      expect(await isComplete(fullPointsStep, studentUser)).toBe(true);
    });

    it('completes an attempt-threshold step once enough attempts are made', async () => {
      const first = await submit(thresholdStep, studentUser);
      await grade(teacher, first.id, { grade: 1 }, 200);
      expect(await isComplete(thresholdStep, studentUser)).toBe(false);

      const second = await submit(thresholdStep, studentUser);
      await grade(teacher, second.id, { grade: 1 }, 200);
      expect(await isComplete(thresholdStep, studentUser)).toBe(true);
    });

    it.fails('accepts a grade of zero', async () => {
      // KNOWN GAP: UpdateSubmissionDto.grade uses @IsPositive, so 0 is rejected with 400
      const submission = await submit(fullPointsStep, classmateUser);
      await grade(teacher, submission.id, { grade: 0 }, 200);
    });

    it('refuses to grade while autograding is running', async () => {
      const running = await submit(
        autogradeStep,
        classmateUser,
        GradingStatusEnum.RUNNING,
      );
      await grade(teacher, running.id, { grade: 10 }, 409);
    });

    it('validates the grade', async () => {
      const submission = await submit(fullPointsStep, classmateUser);
      await grade(teacher, submission.id, {}, 400);
      await grade(teacher, submission.id, { grade: -1 }, 400);
      await grade(teacher, submission.id, { grade: 'ten' }, 400);
      await grade(teacher, submission.id, { grade: 10, extra: true }, 400);
    });

    it("keeps other teachers out of the course's submissions", async () => {
      const submission = await submit(fullPointsStep, classmateUser);
      await grade(otherTeacher, submission.id, { grade: 10 }, 403);
    });
  });

  describe('who can see and change submissions', () => {
    let studentSubmission: Submission;
    let classmateSubmission: Submission;

    beforeAll(async () => {
      studentSubmission = await submit(checkoffStep, studentUser);
      classmateSubmission = await em
        .fork()
        .findOneOrFail(
          Submission,
          { solution: { step: checkoffStep.id, user: classmateUser.id } },
          { orderBy: { id: 'desc' } },
        );
    });

    it('lets a student read their own submission', async () => {
      await student.get(`/api/submissions/${studentSubmission.id}`).expect(200);
    });

    it.fails("hides a classmate's submission from a student", async () => {
      // KNOWN GAP: findOne only checks course membership, not ownership (returns 200)
      await student
        .get(`/api/submissions/${classmateSubmission.id}`)
        .expect(404);
    });

    it.fails(
      "leaves classmates' submissions out of a student's list",
      async () => {
        // KNOWN GAP: findAll returns every submission in the student's courses
        const res = await student.get('/api/submissions').expect(200);
        const ownerIds = res.body.map(
          (s: { solution: { user: number } }) => s.solution.user,
        );
        expect(new Set(ownerIds)).toEqual(new Set([studentUser.id]));
      },
    );

    it.fails(
      'does not let a TA from another course grade their own work via ?courseId',
      async () => {
        // KNOWN GAP: the guard takes ?courseId as the course to check, and the classmate is a TA
        // there, so they pass; the service only checks they are a member of the real course
        const own = await submit(fullPointsStep, classmateUser);
        await grade(
          classmate,
          own.id,
          { grade: 10 },
          403,
          `?courseId=${otherCourseId}`,
        );
      },
    );
  });
});
