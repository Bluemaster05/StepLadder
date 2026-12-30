import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { MailSettings } from '../src/mail/entities/mail-settings.entity';
import { MailSettingsService } from '../src/mail/mail-settings.service';
import { Role } from '../src/users/enums/role.enum';

const blank = {
  provider: 'SMTP',
  graphTenantId: '',
  graphClientId: '',
  host: '',
  port: 587,
  secure: false,
  username: '',
  fromAddress: 'StepLadder <noreply@localhost>',
  timeZone: '',
};

describe('Admin email page (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let admin: Agent;
  let teacher: Agent;

  const save = async (body: object, status = 200) =>
    admin
      .put('/api/admin/email/settings')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ ...blank, ...body })
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    admin = await loginAs(
      app,
      (await seedUser(em, Role.PLATFORM_ADMIN, 'email.admin')).email,
    );
    teacher = await loginAs(
      app,
      (await seedUser(em, Role.TEACHER, 'email.teacher')).email,
    );
  });

  afterAll(() => ctx.close());

  it('starts with no mail server, so emails are only logged', async () => {
    const res = await admin.get('/api/admin/email/settings').expect(200);
    expect(res.body).toMatchObject({
      host: '',
      port: 587,
      passwordSet: false,
      timeZone: '',
      serverTimeZone: expect.any(String) as string,
    });
  });

  it('saves settings, keeps the password encrypted and never sends it back', async () => {
    const res = await save({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      username: 'apikey',
      password: 'super-secret',
      fromAddress: 'Labs <labs@example.edu>',
      timeZone: 'America/New_York',
    });
    expect(res.body).toMatchObject({
      host: 'smtp.example.com',
      passwordSet: true,
      passwordUnreadable: false,
      timeZone: 'America/New_York',
    });
    expect(JSON.stringify(res.body)).not.toContain('super-secret');

    const row = await ctx.orm.em.fork().findOneOrFail(MailSettings, { id: 1 });
    expect(row.passwordEncrypted).toEqual(expect.any(String));
    expect(row.passwordEncrypted).not.toContain('super-secret');
    await expect(app.get(MailSettingsService).resolve()).resolves.toMatchObject(
      { host: 'smtp.example.com', pass: 'super-secret' },
    );

    // Or an admin's session would be enough to have the password sent somewhere else
    const elsewhere = await save({ host: 'smtp.evil.example' }, 400);
    expect(JSON.stringify(elsewhere.body)).toContain('password');
    await expect(app.get(MailSettingsService).resolve()).resolves.toMatchObject(
      { host: 'smtp.example.com' },
    );

    // Left out keeps it; empty removes it
    expect((await save({ host: 'smtp.example.com' })).body).toMatchObject({
      passwordSet: true,
    });
    expect((await save({ password: '' })).body).toMatchObject({
      passwordSet: false,
    });
  });

  it('refuses a made-up time zone or a From with no address', async () => {
    await save({ timeZone: 'Mars/Olympus' }, 400);
    await save({ fromAddress: 'StepLadder' }, 400);
  });

  it('saves Microsoft Graph settings, with the client secret encrypted', async () => {
    const graph = {
      provider: 'MICROSOFT_GRAPH',
      graphTenantId: 'school.edu',
      graphClientId: 'app-1',
    };
    // Needs all three
    await save(graph, 400);
    await save({ provider: 'CARRIER_PIGEON' }, 400);

    const res = await save({ ...graph, graphClientSecret: 'graph-hush' });
    expect(res.body).toMatchObject({
      ...graph,
      graphClientSecretSet: true,
      graphClientSecretUnreadable: false,
    });
    expect(JSON.stringify(res.body)).not.toContain('graph-hush');
    const row = await ctx.orm.em.fork().findOneOrFail(MailSettings, { id: 1 });
    expect(row.graphClientSecretEncrypted).not.toContain('graph-hush');
    await expect(app.get(MailSettingsService).resolve()).resolves.toMatchObject(
      {
        graph: {
          tenantId: 'school.edu',
          clientId: 'app-1',
          clientSecret: 'graph-hush',
        },
      },
    );

    // Left out keeps it, but it can't be removed while Graph is in use
    await save(graph);
    await save({ ...graph, graphClientSecret: '' }, 400);
    await save({ graphClientSecret: '' });
    await expect(app.get(MailSettingsService).resolve()).resolves.toMatchObject(
      { graph: null },
    );
  });

  it('says to save a server before a test send', async () => {
    await save({});
    const res = await admin
      .post('/api/admin/email/test')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ to: 'someone@example.edu' })
      .expect(400);
    expect((res.body as { message: string }).message).toMatch(
      /Configure and save a mail server before sending a test email/,
    );
  });

  it("reports the mail server's error when a test send fails", async () => {
    // Nothing listens on port 1, so the connection is refused at once
    await save({ host: '127.0.0.1', port: 1 });
    const res = await admin
      .post('/api/admin/email/test')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ to: 'someone@example.edu' })
      .expect(400);
    expect((res.body as { message: string }).message).toMatch(
      /Mail server rejected the message/,
    );
    await save({});
  });

  it('lists every email with a preview', async () => {
    const res = await admin.get('/api/admin/email/templates').expect(200);
    const list = res.body as {
      template: string;
      group: string;
      subject: string;
      html: string;
    }[];
    expect(list.map((t) => t.template)).toContain('verify-email');
    expect(list.map((t) => t.template)).toContain('grading-digest');
    for (const t of list) {
      expect(t.subject.length).toBeGreaterThan(0);
      expect(t.html).toContain('<html');
    }
  });

  it('is for platform admins only', async () => {
    await teacher.get('/api/admin/email/settings').expect(403);
    await teacher.get('/api/admin/email/templates').expect(403);
    await teacher
      .put('/api/admin/email/settings')
      .set('X-CSRF-Token', await csrf(teacher))
      .send(blank)
      .expect(403);
  });
});
