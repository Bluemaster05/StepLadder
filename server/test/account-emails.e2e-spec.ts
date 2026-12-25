import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  anonymous,
  csrf,
  guest,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import { seedUser } from './helpers/factories';
import { captureMail, CapturedMail } from './helpers/mail';
import { EmailToken } from '../src/auth/entities/email-token.entity';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Account emails (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let mail: CapturedMail;

  const register = (email: string, password = TEST_PASSWORD) =>
    anonymous(app)
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Ada', lastName: 'Lovelace' })
      .expect(201);

  const profile = async (agent: Agent) =>
    (await agent.get('/api/auth/profile').expect(200)).body as {
      email: string;
      emailVerifiedAt: string | null;
    };

  const login = (email: string, password: string) =>
    anonymous(app).post('/api/auth/login').send({ email, password });

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    mail = captureMail(app);
  });

  beforeEach(() => mail.clear());

  afterAll(async () => {
    mail.restore();
    await ctx.close();
  });

  describe('verifying an email', () => {
    it('sends a link at sign-up, and the link verifies the account once', async () => {
      const email = uniqueEmail('verify');
      await register(email);
      const agent = await loginAs(app, email);
      expect((await profile(agent)).emailVerifiedAt).toBeNull();

      const verify = mail.last('verify-email', email);
      expect(verify.data).toMatchObject({
        firstName: 'Ada',
        link: expect.stringContaining('/verify-email?token=') as string,
      });
      const token = mail.tokenFrom('verify-email', email);
      // Only a hash is stored
      expect(
        await ctx.orm.em.fork().count(EmailToken, { tokenHash: token }),
      ).toBe(0);

      await anonymous(app)
        .post('/api/auth/verify-email')
        .send({ token })
        .expect(200);
      expect((await profile(agent)).emailVerifiedAt).toEqual(
        expect.any(String),
      );

      await anonymous(app)
        .post('/api/auth/verify-email')
        .send({ token })
        .expect(400);
    });

    it('resends a link, but not twice in a minute or once verified', async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'resend');
      await ctx.orm.em
        .fork()
        .nativeUpdate(User, { id: user.id }, { emailVerifiedAt: null });
      const agent = await loginAs(app, user.email);

      const resend = async (status: number) =>
        agent
          .post('/api/auth/verify-email/resend')
          .set('X-CSRF-Token', await csrf(agent))
          .expect(status);

      await resend(200);
      const first = mail.tokenFrom('verify-email', user.email);
      await resend(429);

      await anonymous(app)
        .post('/api/auth/verify-email')
        .send({ token: first })
        .expect(200);
      await resend(409);
    });

    it('refuses a made-up token', async () => {
      await anonymous(app)
        .post('/api/auth/verify-email')
        .send({ token: 'not-a-real-token' })
        .expect(400);
    });
  });

  describe('forgot password', () => {
    it('answers the same for an unknown email, sending nothing', async () => {
      const res = await anonymous(app)
        .post('/api/auth/forgot-password')
        .send({ email: uniqueEmail('nobody') })
        .expect(200);
      expect((res.body as { message: string }).message).toMatch(
        /If an account has that email/,
      );
      expect(mail.sent).toEqual([]);
    });

    it('resets the password from the link, signs out other sessions, and verifies the email', async () => {
      const email = uniqueEmail('forgot');
      await register(email);
      const oldSession = await loginAs(app, email);

      await anonymous(app)
        .post('/api/auth/forgot-password')
        .send({ email: email.toUpperCase() })
        .expect(200);
      const token = mail.tokenFrom('reset-password', email);

      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({ token, password: 'short' })
        .expect(400);
      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({ token, password: 'a-brand-new-pw' })
        .expect(200);

      await login(email, TEST_PASSWORD).expect(401);
      const agent = await loginAs(app, email, 'a-brand-new-pw');
      expect((await profile(agent)).emailVerifiedAt).toEqual(
        expect.any(String),
      );
      // Its refresh token was revoked with the reset
      await oldSession.post('/api/auth/refresh').expect(401);

      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({ token, password: 'another-pw-1' })
        .expect(400);
    });
  });

  describe('accounts an admin makes', () => {
    let admin: Agent;

    beforeAll(async () => {
      const adminUser = await seedUser(
        ctx.orm.em.fork(),
        Role.PLATFORM_ADMIN,
        'emails.admin',
        { firstName: 'Grace', lastName: 'Hopper' },
      );
      admin = await loginAs(app, adminUser.email);
    });

    it('emails a teacher made without a password a link to choose one', async () => {
      const email = uniqueEmail('invited.teacher');
      await admin
        .post('/api/users/teacher')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ email, firstName: 'Alan', lastName: 'Turing' })
        .expect(201);

      expect(mail.last('set-password', email).data).toMatchObject({
        firstName: 'Alan',
        invitedBy: 'Grace Hopper',
        roleLabel: 'teacher',
        link: expect.stringContaining('welcome=1') as string,
      });
      await anonymous(app)
        .post('/api/auth/reset-password')
        .send({
          token: mail.tokenFrom('set-password', email),
          password: 'turing-pw-1',
        })
        .expect(200);
      const agent = await loginAs(app, email, 'turing-pw-1');
      expect((await profile(agent)).emailVerifiedAt).toEqual(
        expect.any(String),
      );
    });

    it('asks the new address to verify when an admin changes an email', async () => {
      const user = await seedUser(
        ctx.orm.em.fork(),
        Role.STUDENT,
        'adminchange',
      );
      const email = uniqueEmail('adminchange.new');
      await admin
        .patch(`/api/users/${user.id}/email`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ email })
        .expect(200)
        .expect((res) =>
          expect(
            (res.body as { emailVerifiedAt: string | null }).emailVerifiedAt,
          ).toBeNull(),
        );
      expect(mail.last('verify-email', email)).toBeDefined();
    });
  });

  describe('changing your own password', () => {
    const change = async (agent: Agent, body: object, status: number) =>
      agent
        .post('/api/auth/change-password')
        .set('X-CSRF-Token', await csrf(agent))
        .send(body)
        .expect(status);

    it('needs a session, the current password and a long enough new one', async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'pw.refuse');
      const agent = await loginAs(app, user.email);
      const password = 'a-brand-new-pw';

      await change(
        await guest(app),
        { currentPassword: TEST_PASSWORD, password },
        401,
      );
      await change(agent, { currentPassword: 'wrong-password', password }, 400);
      await change(agent, { password }, 400);
      await change(
        agent,
        { currentPassword: TEST_PASSWORD, password: 'short' },
        400,
      );
      await login(user.email, TEST_PASSWORD).expect(201);
    });

    it('changes it and signs out only the other sessions', async () => {
      const user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'pw.change');
      const agent = await loginAs(app, user.email);
      const otherSession = await loginAs(app, user.email);

      await change(
        agent,
        { currentPassword: TEST_PASSWORD, password: 'a-brand-new-pw' },
        200,
      );

      await login(user.email, TEST_PASSWORD).expect(401);
      await login(user.email, 'a-brand-new-pw').expect(201);
      await otherSession.post('/api/auth/refresh').expect(401);
      await agent.post('/api/auth/refresh').expect(201);
    });
  });

  describe('changing your own email', () => {
    let agent: Agent;
    let user: User;

    beforeAll(async () => {
      user = await seedUser(ctx.orm.em.fork(), Role.STUDENT, 'change');
      agent = await loginAs(app, user.email);
    });

    const requestChange = async (body: object, status: number) =>
      agent
        .post('/api/auth/email-change')
        .set('X-CSRF-Token', await csrf(agent))
        .send(body)
        .expect(status);

    it('needs the current password, and an email nobody has', async () => {
      await requestChange(
        { newEmail: uniqueEmail('change.new'), password: 'wrong-password' },
        401,
      );
      await requestChange(
        { newEmail: user.email, password: TEST_PASSWORD },
        409,
      );
      expect(mail.sent).toEqual([]);
    });

    it('changes the email only once the new address confirms', async () => {
      const newEmail = uniqueEmail('change.new');
      await requestChange({ newEmail, password: TEST_PASSWORD }, 200);

      // The old address hears about it too, in case it wasn't them
      expect(mail.last('email-change-requested', user.email).data).toEqual({
        firstName: user.firstName,
        newEmail,
      });
      expect((await profile(agent)).email).toBe(user.email);

      await anonymous(app)
        .post('/api/auth/email-change/confirm')
        .send({ token: mail.tokenFrom('confirm-email-change', newEmail) })
        .expect(200);

      const changed = await profile(agent);
      expect(changed.email).toBe(newEmail);
      expect(changed.emailVerifiedAt).toEqual(expect.any(String));
      await login(newEmail, TEST_PASSWORD).expect(201);
    });
  });
});
