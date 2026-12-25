import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { anonymous, loginAs } from './helpers/auth';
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
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { AssignmentGradeOverride } from '../src/grade-overrides/entities/assignment-grade-override.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Grade export (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let teacher: User;
  let otherTeacher: User;
  let ta: User;
  let ann: User;
  let ben: User;
  let cy: User;
  let courseId: number;
  let emptyCourseId: number;

  const url = (id = courseId) => `/api/courses/${id}/grades/export`;

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const plainText = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    const student = (firstName: string, lastName: string) =>
      seedUser(em, Role.STUDENT, firstName.toLowerCase(), {
        firstName,
        lastName,
      });
    teacher = await seedUser(em, Role.TEACHER);
    otherTeacher = await seedUser(em, Role.TEACHER, 'other-teacher');
    ta = await seedUser(em, Role.STUDENT, 'ta');
    cy = await student('Cy', '=Cole');
    ben = await student('Ben', 'Baker');
    ann = await student('Ann', 'Adams');

    const course = await seedCourse(em, teacher, 'Web "Services" 1');
    courseId = course.id;
    emptyCourseId = (await seedCourse(em, teacher, 'Empty')).id;
    await enroll(em, course, ta, CourseMembershipRole.TEACHING_ASSISTANT);
    for (const user of [cy, ben, ann]) await enroll(em, course, user);

    const lab = await seedAssignment(em, course, { title: 'Lab 1, intro' });
    const labSteps = [
      await seedStep(em, lab, plainText, { order: 1, points: 10 }),
      await seedStep(em, lab, plainText, { order: 2, points: 5 }),
    ];
    const draftStep = await seedStep(em, lab, plainText, {
      order: 3,
      points: 50,
      isDraft: true,
    });
    const quiz = await seedAssignment(em, course, { title: 'Quiz' });
    const quizStep = await seedStep(em, quiz, plainText, { points: 20 });
    const hidden = await seedAssignment(em, course, {
      title: 'Hidden',
      visableToStudents: false,
    });
    const hiddenStep = await seedStep(em, hidden, plainText);

    // Ann: the best attempt counts, and work that isn't exported doesn't
    const first = await seedSolution(em, ann, labSteps[0], { attempts: 2 });
    await seedSubmission(em, first, { grade: 8 });
    await seedSubmission(em, first, { grade: 6 });
    for (const [step, grade] of [
      [labSteps[1], 5],
      [draftStep, 40],
      [hiddenStep, 9],
    ] as const) {
      const solution = await seedSolution(em, ann, step, { attempts: 1 });
      await seedSubmission(em, solution, { grade });
    }
    // Ben: a graded zero, and an override replacing it on the quiz
    const zero = await seedSolution(em, ben, labSteps[0], { attempts: 1 });
    await seedSubmission(em, zero, { grade: 0 });
    em.create(AssignmentGradeOverride, {
      assignment: quiz,
      user: ben,
      grade: 17,
      overriddenBy: teacher,
      overriddenAt: new Date(),
    });
    await em.flush();
    // Cy: handed in, but not graded yet
    const waiting = await seedSolution(em, cy, quizStep, { attempts: 1 });
    await seedSubmission(em, waiting);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('has a row per student and a column per published assignment', async () => {
    const agent = await loginAs(app, teacher.email);
    const res = await agent.get(url()).expect(200);

    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="Web Services 1 grades \d{4}-\d\d-\d\d\.csv"$/,
    );
    expect(res.text.replace(/^\uFEFF/, '').split('\r\n')).toEqual([
      'Last name,First name,Email,"Lab 1, intro (15 pts)",Quiz (20 pts),Total (35 pts)',
      `Adams,Ann,${ann.email},13,,13`,
      `Baker,Ben,${ben.email},0,17,17`,
      `'=Cole,Cy,${cy.email},,,`,
      '',
    ]);
  });

  it('is only a header for a course with no students or assignments', async () => {
    const agent = await loginAs(app, teacher.email);
    const res = await agent.get(url(emptyCourseId)).expect(200);
    expect(res.text).toBe('\uFEFFLast name,First name,Email,Total (0 pts)\r\n');
  });

  it("is only for the course's teacher", async () => {
    await anonymous(app).get(url()).expect(401);
    for (const [user, status] of [
      [otherTeacher, 404],
      [ta, 403],
      [ann, 403],
    ] as const) {
      const agent = await loginAs(app, user.email);
      await agent.get(url()).expect(status);
    }
  });
});
