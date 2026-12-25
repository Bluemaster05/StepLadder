import { createTestApp, TestApp } from './helpers/app';
import { anonymous, loginAs } from './helpers/auth';
import { enroll, seedCourse, seedUser } from './helpers/factories';
import { AppShellDto } from '../src/app-shell/dto/app-shell.dto';
import { Role } from '../src/users/enums/role.enum';

describe('GET /api/app-shell (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('answers the same as the requests it stands for, for each kind of account', async () => {
    const em = ctx.orm.em.fork();
    const teacher = await seedUser(em, Role.TEACHER);
    const student = await seedUser(em, Role.STUDENT);
    const admin = await seedUser(em, Role.PLATFORM_ADMIN);
    const current = await seedCourse(em, teacher, 'Current');
    const archived = await seedCourse(em, teacher, 'Archived');
    archived.archivedAt = new Date();
    await em.flush();
    await enroll(em, current, student);
    await enroll(em, archived, student);

    for (const [user, titles, archivedCount] of [
      [teacher, ['Current'], 1],
      [student, ['Current'], 1],
      [admin, [], 0],
    ] as const) {
      const agent = await loginAs(ctx.app, user.email);
      const { body } = await agent.get('/api/app-shell').expect(200);
      const shell = body as AppShellDto;
      expect(shell.courses.map((c) => c.title)).toEqual(titles);
      expect(shell.archivedCourseCount).toBe(archivedCount);
      expect(shell.feedbackEnabled).toBe(false);
      expect(shell.user).toEqual((await agent.get('/api/auth/profile')).body);
      expect(shell.courses).toEqual((await agent.get('/api/courses')).body);
      expect(JSON.stringify(shell)).not.toContain('hashedPassword');
    }
  });

  it('needs a signed-in user', async () => {
    await anonymous(ctx.app).get('/api/app-shell').expect(401);
  });
});
