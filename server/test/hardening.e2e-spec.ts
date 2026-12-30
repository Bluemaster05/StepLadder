import { INestApplication } from '@nestjs/common';
import * as http from 'http';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  anonymous,
  csrf,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import { captureMail, CapturedMail } from './helpers/mail';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedUser,
} from './helpers/factories';
import { MAX_WRONG_PASSWORDS } from '../src/auth/auth-limits.service';
import { MAX_BATCH } from '../src/agent-access/agent-token.guard';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

/** What an attacker with a free student account, or none, would try. */
describe('Hardening (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let mail: CapturedMail;
  let types: LookupTypes;
  let admin: Agent;
  let teacher: Agent;
  let teacherUser: User;
  let student: Agent;
  let studentUser: User;
  let stranger: Agent;
  let strangerUser: User;
  let port: number;

  const NEW_PASSWORD = 'a-brand-new-password';

  const login = (email: string, password = TEST_PASSWORD) =>
    anonymous(app).post('/api/auth/login').send({ email, password });

  const send = async (
    agent: Agent,
    method: 'post' | 'patch',
    url: string,
    body: object,
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    await app.listen(0, '127.0.0.1');
    port = Number(new URL(await app.getUrl()).port);
    mail = captureMail(app);
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    teacherUser = await seedUser(em, Role.TEACHER);
    studentUser = await seedUser(em, Role.STUDENT);
    strangerUser = await seedUser(em, Role.STUDENT, 'stranger');
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    student = await loginAs(app, studentUser.email);
    stranger = await loginAs(app, strangerUser.email);
  });

  afterAll(async () => {
    mail.restore();
    await ctx.close();
  });

  describe('signing in', () => {
    it('stops guessing one account, without locking out the rest', async () => {
      const email = uniqueEmail('guessed');
      for (let i = 0; i < MAX_WRONG_PASSWORDS; i++) {
        await login(email, `guess-${i}`).expect(401);
      }
      await login(email, 'one more').expect(429);
      await login(studentUser.email).expect(201);
    });

    it("doesn't lock out a browser the owner has used before", async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'owner');
      const browser = await loginAs(app, user.email);
      for (let i = 0; i < MAX_WRONG_PASSWORDS; i++) {
        await login(user.email, `guess-${i}`).expect(401);
      }
      await login(user.email).expect(429);
      await browser
        .post('/api/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(201);
    });

    it.each(['Pa55', 'password123', 'QWERTY123'])(
      'refuses the weak new password %s',
      async (password) => {
        await anonymous(app)
          .post('/api/auth/register')
          .send({
            email: uniqueEmail('weak'),
            password,
            firstName: 'Ada',
            lastName: 'Lovelace',
          })
          .expect(400);
      },
    );
  });

  describe('links and tokens from before an account was taken back', () => {
    it("can't move the account after its password was reset", async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'victim');
      // Whoever knows the old password asks to move the account to their address
      const thief = await loginAs(app, user.email);
      const res = await send(thief, 'post', '/api/auth/email-change', {
        newEmail: uniqueEmail('thief'),
        password: TEST_PASSWORD,
      });
      expect(res.status).toBe(200);
      const moveToken = mail.tokenFrom('confirm-email-change');

      // The owner is told, and resets the password
      await anonymous(app)
        .post('/api/auth/forgot-password')
        .send({ email: user.email })
        .expect(200);
      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({
          token: mail.tokenFrom('reset-password', user.email),
          password: NEW_PASSWORD,
        })
        .expect(200);

      await anonymous(app)
        .post('/api/auth/email-change/confirm')
        .send({ token: moveToken })
        .expect(400);
      await login(user.email, NEW_PASSWORD).expect(201);
    });

    it('stop working when an admin corrects the email they went to', async () => {
      const mistyped = uniqueEmail('mistyped');
      const created = await send(admin, 'post', '/api/users', {
        email: mistyped,
        firstName: 'New',
        lastName: 'Teacher',
        roles: [Role.TEACHER],
      });
      expect(created.status).toBe(201);
      const token = mail.tokenFrom('set-password', mistyped);

      const { id } = created.body as { id: number };
      const moved = await send(admin, 'patch', `/api/users/${id}/email`, {
        email: uniqueEmail('right'),
      });
      expect(moved.status).toBe(200);

      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({ token, password: NEW_PASSWORD })
        .expect(400);
    });

    it("include agents' access tokens after a reset", async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.TEACHER, 'agents');
      const agent = await loginAs(app, user.email);
      const made = await send(agent, 'post', '/api/agent-access/tokens', {
        name: 'Left behind',
        expiresInDays: 365,
      });
      const { token } = made.body as { token: string };
      const list = () =>
        anonymous(app)
          .post('/api/mcp')
          .set('Accept', 'application/json, text/event-stream')
          .set('Authorization', `Bearer ${token}`)
          .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      await list().expect(200);

      const reset = await send(
        admin,
        'patch',
        `/api/users/${user.id}/password`,
        { password: NEW_PASSWORD },
      );
      expect(reset.status).toBe(200);
      await list().expect(401);
    });
  });

  describe('sending forms', () => {
    // The token comes first: awaiting a request sends it
    const post = (agent: Agent, token: string) =>
      agent.post('/api/submissions').set('X-CSRF-Token', token);

    it.each([
      ['a list with a huge index', 'content[4294967294]', 'nesting too deep'],
      ['nested fields', 'a[b][c][d]', 'nesting too deep'],
      ['a very long name', 'x'.repeat(200), 'name too long'],
    ])('refuses %s at once', async (_name, field, reason) => {
      const started = Date.now();
      const token = await csrf(stranger);
      const res = await post(stranger, token)
        .field('step_id', '1')
        .field(field, 'x');
      expect(res.status).toBe(400);
      expect(res.body.message).toContain(reason);
      expect(Date.now() - started).toBeLessThan(2000);
    });

    it("doesn't let unfinished uploads keep others from sending theirs", async () => {
      // Real connections, since these stay open while someone else uploads
      const url = `http://127.0.0.1:${port}/api`;
      const cookies: string[] = [];
      const keep = (res: Response) =>
        cookies.push(
          ...res.headers.getSetCookie().map((cookie) => cookie.split(';')[0]),
        );
      keep(
        await fetch(`${url}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: strangerUser.email,
            password: TEST_PASSWORD,
          }),
        }),
      );
      const tokens = await fetch(`${url}/auth/csrf-token`, {
        headers: { cookie: cookies.join('; ') },
      });
      keep(tokens);
      const { token } = (await tokens.json()) as { token: string };
      const unfinished = Array.from({ length: 8 }, () => {
        const req = http.request(`${url}/submissions`, {
          method: 'POST',
          headers: {
            cookie: cookies.join('; '),
            'x-csrf-token': token,
            'content-type': 'multipart/form-data; boundary=x',
            // Far more than there is disk
            'content-length': 1e15,
          },
        });
        req.on('error', () => undefined);
        req.write('--x\r\n');
        return req;
      });
      try {
        await new Promise((resolve) => setTimeout(resolve, 300));
        const lab = await send(teacher, 'post', '/api/labs', { name: 'Mine' });
        const { id } = lab.body as { id: number };
        await teacher
          .post(`/api/labs/${id}/samples`)
          .set('X-CSRF-Token', await csrf(teacher))
          .field('name', 'one')
          .field('kind', 'FILE')
          .attach('file', Buffer.from('hello'), 'hello.txt')
          .expect(201);
      } finally {
        unfinished.forEach((req) => req.destroy());
      }
    });

    it('refuses more fields than any form has', async () => {
      const request = post(stranger, await csrf(stranger));
      for (let i = 0; i < 60; i++) void request.field(`f${i}`, 'x');
      const res = await request;
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Too many fields');
    });

    it("takes a file only for a step the sender can open, that takes one, and isn't too big for it", async () => {
      const em = ctx.orm.em.fork();
      const course = await seedCourse(
        em,
        await em.findOneOrFail(User, teacherUser.id),
      );
      await enroll(em, course, await em.findOneOrFail(User, studentUser.id));
      const assignment = await seedAssignment(em, course);
      const checkoff = types.grading[GradingTypeEnum.CHECKOFF];
      const written = await seedStep(em, assignment, {
        gradingType: checkoff,
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      });
      const upload = await seedStep(em, assignment, {
        gradingType: checkoff,
        submissionType: types.submission[SubmissionTypeEnum.FileUpload],
      });
      await em.nativeUpdate(Step, { id: upload.id }, { maxUploadMb: 1 });
      const file = Buffer.alloc(16);

      const sendTo = async (agent: Agent, stepId: number, bytes = file) =>
        post(agent, await csrf(agent))
          .field('step_id', stepId)
          .attach('file', bytes, 'work.zip');
      expect((await sendTo(stranger, upload.id)).status).toBe(404);
      expect((await sendTo(student, written.id)).status).toBe(400);
      expect(
        (await sendTo(student, upload.id, Buffer.alloc(3 * 1024 * 1024)))
          .status,
      ).toBe(413);
      await post(student, await csrf(student))
        .attach('file', file, 'work.zip')
        .field('step_id', upload.id)
        .expect(400);
      expect((await sendTo(student, upload.id)).status).toBe(201);
    });
  });

  it("keeps a locked step's instructions and files from students", async () => {
    const em = ctx.orm.em.fork();
    const course = await seedCourse(
      em,
      await em.findOneOrFail(User, teacherUser.id),
    );
    const learner = await em.findOneOrFail(User, studentUser.id);
    await enroll(em, course, learner);
    const assignment = await seedAssignment(em, course, {
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    const kinds = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    const first = await seedStep(em, assignment, kinds, {
      order: 1,
      step_html: 'first instructions',
    });
    const second = await seedStep(em, assignment, kinds, {
      order: 2,
      step_html: 'second instructions',
    });
    const attachments = `/api/assignments/${assignment.id}/attachments`;
    const link = await send(
      teacher,
      'post',
      `${attachments}/links?stepId=${second.id}`,
      { url: 'https://example.edu/solution' },
    );
    expect(link.status).toBe(201);

    const instructions = async (agent: Agent) =>
      (
        (
          await agent
            .get(`/api/steps?assignmentId=${assignment.id}`)
            .expect(200)
        ).body as { id: number; step_html: string | null }[]
      ).map((step) => step.step_html);
    const one = async (agent: Agent) =>
      (
        (await agent.get(`/api/steps/${second.id}`).expect(200)).body as {
          step_html: string | null;
        }
      ).step_html;

    expect(await instructions(student)).toEqual(['first instructions', null]);
    expect(await one(student)).toBeNull();
    expect((await student.get(attachments).expect(200)).body).toEqual([]);
    expect(await instructions(teacher)).toEqual([
      'first instructions',
      'second instructions',
    ]);

    await seedSolution(em, learner, first, { isComplete: true });
    expect(await one(student)).toBe('second instructions');
    expect((await student.get(attachments).expect(200)).body).toHaveLength(1);
  });

  it('counts every message of an MCP batch, and limits how many fit in one', async () => {
    const made = await send(teacher, 'post', '/api/agent-access/tokens', {
      name: 'Batches',
      expiresInDays: 30,
    });
    const { token } = made.body as { token: string };
    const batch = (size: number, bearer = token) =>
      anonymous(app)
        .post('/api/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Authorization', `Bearer ${bearer}`)
        .send(
          Array.from({ length: size }, (_, id) => ({
            jsonrpc: '2.0',
            id,
            method: 'tools/list',
          })),
        );
    await batch(MAX_BATCH + 1).expect(400);
    for (let i = 0; i < 12; i++) await batch(MAX_BATCH).expect(200);
    await batch(1).expect(429);
    // Without a token that works, a body is only read up to the usual size
    await batch(3000, 'slp_made-up').expect(413);
  });

  it("doesn't tell a teacher about accounts that can't join their course", async () => {
    const em = ctx.orm.em.fork();
    const other = await seedUser(em, Role.TEACHER, 'other');
    const course = await seedCourse(
      em,
      await em.findOneOrFail(User, teacherUser.id),
    );
    const res = await send(
      teacher,
      'post',
      `/api/courses/${course.id}/member`,
      { userId: other.id, role: 'STUDENT' },
    );
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain(other.email);
  });
});
