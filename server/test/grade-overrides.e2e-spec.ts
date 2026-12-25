import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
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
import { Submission } from '../src/submissions/entities/submission.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { StepGradePolicyEnum } from '../src/steps/enums/stepGradePolicy.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';

interface Override {
  grade: number;
  originalGrade: number | null;
  overriddenBy: { id: number } | null;
}
interface StaffView {
  pointsEarned: number;
  gradeOverride: Override | null;
  steps: {
    score: number;
    isComplete: boolean;
    isUnlocked: boolean;
    gradeOverride: Override | null;
    submissions: { grade: number }[];
  }[];
}
interface StudentView {
  gradeOverride: Override | null;
  steps: { grade: number | null; gradeOverride: Override | null }[];
}

describe('Kept grades and grade overrides (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let teacherUser: User;
  let studentUser: User;
  let courseId: number;
  let assignmentId: number;
  let steps: Step[];

  const set = async (agent: Agent, url: string, body: object, status = 204) =>
    agent
      .put(`/api/${url}/grade-override`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);
  const clear = async (agent: Agent, url: string, status = 204) =>
    agent
      .delete(`/api/${url}/grade-override`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);
  const setPolicy = async (policy: string, status = 200) =>
    teacher
      .patch(`/api/steps/${steps[0].id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .field('grade_policy', policy)
      .expect(status);

  const stepUrl = (index = 0) =>
    `steps/${steps[index].id}/students/${studentUser.id}`;
  const assignmentUrl = () =>
    `assignments/${assignmentId}/students/${studentUser.id}`;

  const staffView = async () =>
    (await teacher.get(`/api/${assignmentUrl()}/steps`).expect(200))
      .body as StaffView;
  const studentView = async () =>
    (await student.get(`/api/steps/progress/${assignmentId}`).expect(200))
      .body as StudentView;
  /** The assignment's points everywhere they are listed without the steps. */
  const listedPoints = async () => {
    const breakdown = await teacher
      .get(`/api/assignments/${assignmentId}/students`)
      .expect(200);
    const course = await teacher
      .get(`/api/assignments/students/${studentUser.id}/progress`)
      .query({ courseId })
      .expect(200);
    const mine = await student.get('/api/assignments/progress').expect(200);
    const rows = breakdown.body as { pointsEarned: number }[];
    const courseItems = course.body as { items: { pointsEarned: number }[] };
    const myItems = mine.body as { items: { pointsEarned: number }[] };
    return [rows[0], courseItems.items[0], myItems.items[0]].map(
      (item) => item.pointsEarned,
    );
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER);
    const otherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacherUser);
    courseId = course.id;
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    const assignment = await seedAssignment(em, course, {
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    assignmentId = assignment.id;
    const autograde = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    // Finished with full points, which neither attempt has
    steps = [
      await seedStep(em, assignment, autograde, {
        order: 1,
        gradingFileName: 'grader.zip',
      }),
      await seedStep(em, assignment, autograde, {
        order: 2,
        gradingFileName: 'grader.zip',
      }),
    ];
    const solution = await seedSolution(em, studentUser, steps[0], {
      attempts: 2,
    });
    for (const [grade, day] of [
      [8, 1],
      [5, 2],
    ]) {
      const submission = await seedSubmission(em, solution, {
        grade,
        status: GradingStatusEnum.GRADED,
      });
      submission.createdAt = new Date(2026, 0, day);
    }
    await em.flush();

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('keeps the highest grade unless the step keeps the latest', async () => {
    expect((await staffView()).steps[0].score).toBe(8);
    expect((await studentView()).steps[0].grade).toBe(8);
    expect(await listedPoints()).toEqual([8, 8, 8]);

    const res = await setPolicy(StepGradePolicyEnum.LATEST);
    expect((res.body as { gradePolicy: string }).gradePolicy).toBe('LATEST');
    expect((await staffView()).steps[0].score).toBe(5);
    expect((await studentView()).steps[0].grade).toBe(5);
    expect(await listedPoints()).toEqual([5, 5, 5]);

    await setPolicy('AVERAGE', 400);
    await setPolicy(StepGradePolicyEnum.HIGHEST);
  });

  it('replaces a step grade, keeps the original, and can complete the step', async () => {
    await set(teacher, stepUrl(), { grade: 10 });

    const staff = await staffView();
    expect(staff.steps[0]).toMatchObject({
      score: 10,
      isComplete: true,
      gradeOverride: {
        grade: 10,
        originalGrade: 8,
        overriddenBy: { id: teacherUser.id },
      },
    });
    expect(staff.steps[1].isUnlocked).toBe(true);
    expect(staff.steps[0].submissions.map((s) => s.grade)).toEqual([5, 8]);
    expect(await listedPoints()).toEqual([10, 10, 10]);
    expect((await studentView()).steps[0]).toMatchObject({
      grade: 10,
      gradeOverride: { originalGrade: 8 },
    });
  });

  it("doesn't send the teacher's account with the student's submission", async () => {
    const submission = await em.fork().findOneOrFail(Submission, {
      solution: { user: studentUser.id },
      grade: 8,
    });
    const res = await student
      .get(`/api/submissions/${submission.id}`)
      .expect(200);
    expect(JSON.stringify(res.body)).not.toContain('gradeOverriddenBy');
    expect((res.body as { grade: number }).grade).toBe(8);
  });

  it('shows the override in the grader, and only lets the teacher change it', async () => {
    const queue = await teacher
      .get('/api/grader-queue')
      .query({ state: 'graded' })
      .expect(200);
    const [item] = (
      queue.body as { items: { solutionId: number; gradeOverride: number }[] }
    ).items;
    expect(item.gradeOverride).toBe(10);
    for (const [agent, can] of [
      [teacher, true],
      [ta, false],
    ] as const) {
      const detail = await agent
        .get(`/api/grader-queue/${item.solutionId}`)
        .expect(200);
      expect(
        (detail.body as { canOverrideGrade: boolean }).canOverrideGrade,
      ).toBe(can);
    }
  });

  it('replaces the assignment grade and keeps the sum of the steps', async () => {
    await set(teacher, assignmentUrl(), { grade: 15 });
    await set(teacher, assignmentUrl(), { grade: 17 });

    const staff = await staffView();
    expect(staff.pointsEarned).toBe(17);
    expect(staff.gradeOverride).toMatchObject({ grade: 17, originalGrade: 10 });
    expect(staff.steps[0].score).toBe(10);
    expect(await listedPoints()).toEqual([17, 17, 17]);
    expect((await studentView()).gradeOverride).toMatchObject({
      grade: 17,
      originalGrade: 10,
    });
  });

  it('brings the earned grades back when the overrides are removed', async () => {
    await clear(teacher, assignmentUrl());
    await clear(teacher, stepUrl());
    const staff = await staffView();
    expect(staff).toMatchObject({ pointsEarned: 8, gradeOverride: null });
    expect(staff.steps[0]).toMatchObject({
      score: 8,
      isComplete: false,
      gradeOverride: null,
    });
    expect(staff.steps[1].isUnlocked).toBe(false);
    expect(await listedPoints()).toEqual([8, 8, 8]);
  });

  it('checks the grade and who it is for', async () => {
    await set(teacher, stepUrl(), { grade: 11 }, 400);
    await set(teacher, assignmentUrl(), { grade: 21 }, 400);
    await set(teacher, stepUrl(), { grade: -1 }, 400);
    await set(teacher, stepUrl(), { grade: 1.5 }, 400);
    await set(teacher, stepUrl(1), { grade: 5 }, 404);
    await set(
      teacher,
      `assignments/${assignmentId}/students/${teacherUser.id}`,
      { grade: 5 },
      404,
    );
  });

  it('is only for the teacher of the course', async () => {
    for (const agent of [ta, student, otherTeacher]) {
      for (const url of [stepUrl(), assignmentUrl()]) {
        await set(agent, url, { grade: 5 }, 403);
        await clear(agent, url, 403);
      }
    }
  });
});
