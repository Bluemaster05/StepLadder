import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, guest, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';

const TOTALS_URL = '/api/courses/platform-totals';

describe('GET /api/courses/platform-totals (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let admin: Agent;
  let teacherAdmin: Agent;
  let teacher: Agent;
  let student: Agent;

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    const teacherAdminUser = await seedUser(em, [
      Role.TEACHER,
      Role.PLATFORM_ADMIN,
    ]);
    const teacherUser = await seedUser(em, Role.TEACHER);
    const studentUser = await seedUser(em, Role.STUDENT);
    const taUser = await seedUser(em, Role.STUDENT, 'ta');

    const first = await seedCourse(em, teacherUser);
    const second = await seedCourse(em, teacherAdminUser);
    const archived = await seedCourse(em, teacherUser);
    archived.archivedAt = new Date();
    await em.flush();

    await seedAssignment(em, first);
    await seedAssignment(em, archived);
    await seedAssignment(em, second, { visableToStudents: false });

    await enroll(em, first, studentUser);
    await enroll(em, second, studentUser);
    await enroll(em, archived, studentUser);
    await enroll(em, first, taUser, CourseMembershipRole.TEACHING_ASSISTANT);

    admin = await loginAs(app, adminUser.email);
    teacherAdmin = await loginAs(app, teacherAdminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("counts every teacher's courses, archived ones included", async () => {
    const expected = {
      activeCourses: 2,
      archivedCourses: 1,
      visibleAssignments: 2,
      hiddenAssignments: 1,
      studentEnrollments: 3,
      teachingAssistantEnrollments: 1,
    };
    expect((await admin.get(TOTALS_URL).expect(200)).body).toEqual(expected);
    // Not only the courses they teach
    expect((await teacherAdmin.get(TOTALS_URL).expect(200)).body).toEqual(
      expected,
    );
  });

  it('is for platform admins only', async () => {
    await teacher.get(TOTALS_URL).expect(403);
    await student.get(TOTALS_URL).expect(403);
    await (await guest(app)).get(TOTALS_URL).expect(401);
  });
});
