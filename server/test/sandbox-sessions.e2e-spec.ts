import path from 'path';
import { ServiceUnavailableException } from '@nestjs/common';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, loginAs, type Agent } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { SandboxClient, type SandboxAction } from '../src/labs/sandboxClient';
import { SandboxSession } from '../src/labs/entities/sandbox-session.entity';
import { SandboxSessionStatusEnum } from '../src/labs/enums/sandboxSession.enum';
import { PlatformSettings } from '../src/grader-configs/entities/platform-settings.entity';

interface SessionBody {
  id: number;
  status: string;
  [key: string]: unknown;
}

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');

// The sandbox process isn't running in tests: its client is stubbed, and tests move
// sessions to READY themselves where the sandbox would.
describe('Sandbox sessions (e2e)', () => {
  let t: TestApp;
  let teacher: Agent;
  let otherTeacher: Agent;
  let calls: { action: SandboxAction; sessionId: number }[];
  let sandboxDown: boolean;

  beforeAll(async () => {
    t = await createTestApp();
    const em = t.orm.em.fork();
    const [teacherUser, otherUser] = await Promise.all([
      seedUser(em, Role.TEACHER, 'shell.teacher'),
      seedUser(em, Role.TEACHER, 'shell.other'),
    ]);
    teacher = await loginAs(t.app, teacherUser.email);
    otherTeacher = await loginAs(t.app, otherUser.email);

    vi.spyOn(t.app.get(SandboxClient), 'call').mockImplementation(
      (action, sessionId) => {
        if (sandboxDown) {
          return Promise.reject(
            new ServiceUnavailableException('Sandbox down'),
          );
        }
        calls.push({ action, sessionId });
        return Promise.resolve({});
      },
    );
  });

  beforeEach(async () => {
    calls = [];
    sandboxDown = false;
    const em = t.orm.em.fork();
    await em.nativeDelete(SandboxSession, {});
    await em.nativeUpdate(
      PlatformSettings,
      {},
      { sandboxShellEnabled: true, maxSandboxSessions: 5 },
    );
  });

  afterAll(async () => {
    await t.close();
  });

  const labWithSample = async (agent: Agent = teacher, grader = true) => {
    const lab = (
      await agent
        .post('/api/labs')
        .set('X-CSRF-Token', await csrf(agent))
        .send({ name: 'Shell lab' })
        .expect(201)
    ).body as { id: number };
    if (grader) {
      await agent
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(agent))
        .attach('file', GRADER_ZIP)
        .expect(200);
    }
    const sample = (
      await agent
        .post(`/api/labs/${lab.id}/samples`)
        .set('X-CSRF-Token', await csrf(agent))
        .field('name', 'Text answer')
        .field('kind', 'TEXT')
        .field('textContent', 'print("hi")')
        .expect(201)
    ).body as { id: number };
    return { labId: lab.id, sampleId: sample.id };
  };

  /** POST a session start; the response's body, after checking its status. */
  const start = async (
    labId: number,
    sampleId: number,
    status: number,
    agent = teacher,
  ) =>
    (
      await agent
        .post(`/api/labs/${labId}/session`)
        .set('X-CSRF-Token', await csrf(agent))
        .send({ sampleId })
        .expect(status)
    ).body as SessionBody;

  const markReady = (id: number) =>
    t.orm.em
      .fork()
      .nativeUpdate(
        SandboxSession,
        { id },
        { status: SandboxSessionStatusEnum.READY },
      );

  it('starts a session and asks the sandbox to start it', async () => {
    const { labId, sampleId } = await labWithSample();
    const res = await start(labId, sampleId, 201);
    expect(res).toMatchObject({
      labId,
      sampleId,
      sampleName: 'Text answer',
      status: 'STARTING',
      endReason: null,
      idleMinutes: 15,
      maxMinutes: 60,
    });
    expect(calls).toEqual([{ action: 'start', sessionId: res.id }]);

    const active = await teacher.get(`/api/labs/${labId}/session`).expect(200);
    expect(active.body).toMatchObject({
      shellEnabled: true,
      session: { id: res.id, status: 'STARTING' },
    });
  });

  it('needs a grader and a sample of the lab', async () => {
    const noGrader = await labWithSample(teacher, false);
    await start(noGrader.labId, noGrader.sampleId, 400);
    const other = await labWithSample();
    await start(other.labId, noGrader.sampleId, 404);
  });

  it("hides another teacher's lab and session", async () => {
    const { labId, sampleId } = await labWithSample();
    await start(labId, sampleId, 404, otherTeacher);
    const res = await start(labId, sampleId, 201);
    await otherTeacher.get(`/api/sandbox-sessions/${res.id}`).expect(404);
    await otherTeacher
      .delete(`/api/sandbox-sessions/${res.id}`)
      .set('X-CSRF-Token', await csrf(otherTeacher))
      .expect(404);
  });

  it('keeps one session per teacher', async () => {
    const { labId, sampleId } = await labWithSample();
    const first = await start(labId, sampleId, 201);
    const second = await start(labId, sampleId, 201);
    expect(calls).toEqual([
      { action: 'start', sessionId: first.id },
      { action: 'end', sessionId: first.id },
      { action: 'start', sessionId: second.id },
    ]);
    const old = await teacher
      .get(`/api/sandbox-sessions/${first.id}`)
      .expect(200);
    expect(old.body).toMatchObject({ status: 'ENDED', endReason: 'USER' });
  });

  it('refuses when admins turned shells off or too many are open', async () => {
    const { labId, sampleId } = await labWithSample();
    const em = t.orm.em.fork();
    await em.nativeUpdate(PlatformSettings, {}, { sandboxShellEnabled: false });
    await start(labId, sampleId, 403);
    const active = await teacher.get(`/api/labs/${labId}/session`).expect(200);
    expect(active.body).toMatchObject({ shellEnabled: false });

    await em.nativeUpdate(
      PlatformSettings,
      {},
      { sandboxShellEnabled: true, maxSandboxSessions: 1 },
    );
    const other = await labWithSample(otherTeacher);
    await start(other.labId, other.sampleId, 201, otherTeacher);
    await start(labId, sampleId, 409);
  });

  it('records why a session could not start when the sandbox is down', async () => {
    const { labId, sampleId } = await labWithSample();
    sandboxDown = true;
    await start(labId, sampleId, 503);
    const active = await teacher.get(`/api/labs/${labId}/session`).expect(200);
    expect(active.body).toMatchObject({
      session: { status: 'ENDED', endReason: 'ERROR', error: 'Sandbox down' },
    });
  });

  it('changes steps and resets only once the session is ready', async () => {
    const { labId, sampleId } = await labWithSample();
    const { id } = await start(labId, sampleId, 201);
    const stage = async (body: object, status: number) =>
      teacher
        .post(`/api/sandbox-sessions/${id}/stage`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send(body)
        .expect(status);
    await stage({ stage: 'RUN' }, 409);

    await markReady(id);
    const moved = await stage({ stage: 'RUN' }, 200);
    expect(moved.body).toMatchObject({
      id,
      stage: 'WORKSPACE',
      hasSetupStep: false,
      hasBuildStep: false,
      lastRunId: null,
    });
    await stage({ stage: 'BUILD' }, 200);
    await stage({ stage: 'NOPE' }, 400);
    await teacher
      .post(`/api/sandbox-sessions/${id}/reset`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    expect(calls.map((c) => c.action)).toEqual([
      'start',
      'stage/RUN',
      'stage/BUILD',
      'reset',
    ]);

    const logs = await teacher
      .get(`/api/sandbox-sessions/${id}/image-logs`)
      .expect(200);
    expect(logs.body).toEqual({ setup: null, build: null });
  });

  it('ends a session, even when the sandbox is down', async () => {
    const { labId, sampleId } = await labWithSample();
    const { id } = await start(labId, sampleId, 201);
    await markReady(id);
    sandboxDown = true;
    const res = await teacher
      .delete(`/api/sandbox-sessions/${id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    expect(res.body).toMatchObject({ status: 'ENDED', endReason: 'USER' });
  });
});
