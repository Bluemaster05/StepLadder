import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Server } from 'net';
import { gzipSync } from 'zlib';
import { pack } from 'tar-stream';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, loginAs, type Agent } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { LabRun } from '../src/labs/entities/lab-run.entity';
import { LabSample } from '../src/labs/entities/lab-sample.entity';
import { Lab } from '../src/labs/entities/lab.entity';
import { SandboxSession } from '../src/labs/entities/sandbox-session.entity';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
} from '../src/labs/enums/sandboxSession.enum';
import { SandboxClient } from '../src/labs/sandboxClient';
import { checkpointPath } from '../src/labs/checkpoints';
import { getLabRunDir } from '../src/common/functions/storagePaths';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GraderImageBuild } from '../src/grader-images/entities/grader-image-build.entity';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from '../src/grader-images/enums/graderImageBuild.enum';
import { appUrl } from '../src/agent-access/agent-mcp.service';

const tarGz = async (files: Record<string, string>) => {
  const p = pack();
  const chunks: Buffer[] = [];
  p.on('data', (chunk: unknown) => {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
  });
  const done = new Promise<void>((resolve) => p.on('end', () => resolve()));
  for (const [name, body] of Object.entries(files)) {
    p.entry({ name: `./${name}` }, body);
  }
  p.finalize();
  await done;
  return gzipSync(Buffer.concat(chunks));
};

// Each MCP tool an agent works a lab with, over a real connection. No sandbox or worker
// runs here: the tests write what those would to the database and to disk.
describe('Agent tools (e2e)', () => {
  let t: TestApp;
  let root: string;
  let client: Client;
  let labId: number;
  let sampleId: number;
  let sandboxCalls: string[];
  let onSandboxCall: (action: string, sessionId: number) => Promise<void>;

  const fork = (): EntityManager => t.orm.em.fork();

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [part] = result.content as { text: string }[];
    return { isError: result.isError === true, text: part.text };
  };

  /** A tool's JSON reply; fails the test with the tool's message when it errors. */
  const json = async <T>(name: string, args: Record<string, unknown> = {}) => {
    const result = await call(name, args);
    if (result.isError) throw new Error(`${name}: ${result.text}`);
    return JSON.parse(result.text) as T;
  };

  const errorOf = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    return result.text;
  };

  const addRun = async (over: Partial<LabRun> = {}) => {
    const em = fork();
    const run = em.create(LabRun, {
      lab: em.getReference(Lab, labId),
      sample: em.getReference(LabSample, sampleId),
      status: GradingStatusEnum.GRADED,
      startedAt: new Date(),
      finishedAt: new Date(),
      ...over,
    });
    await em.persist(run).flush();
    return run.id;
  };

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tools-e2e-'));
    vi.stubEnv('STORAGE_DIR', root);
    t = await createTestApp();
    await t.app.listen(0, '127.0.0.1');
    const server: unknown = t.app.getHttpServer();
    const address = server instanceof Server ? server.address() : null;
    if (!address || typeof address === 'string') throw new Error('No port');

    const user = await seedUser(fork(), Role.TEACHER, 'agent.tools');
    const teacher: Agent = await loginAs(t.app, user.email);
    const token = (
      await teacher
        .post('/api/agent-access/tokens')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ name: 'Tools', expiresInDays: 30 })
        .expect(201)
    ).body as { token: string };
    client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${address.port}/api/mcp`),
        {
          requestInit: { headers: { Authorization: `Bearer ${token.token}` } },
        },
      ),
    );

    vi.spyOn(t.app.get(SandboxClient), 'call').mockImplementation(
      async (action, sessionId) => {
        sandboxCalls.push(action);
        await onSandboxCall(action, sessionId);
        return {};
      },
    );
  });

  beforeEach(async () => {
    sandboxCalls = [];
    onSandboxCall = () => Promise.resolve();
    labId = (await json<{ id: number }>('create_lab', { name: 'Tools lab' }))
      .id;
    await json('push_grader', {
      labId,
      files: [{ path: 'run.sh', content: 'true\n' }],
    });
    sampleId = (
      await json<{ sampleId: number }>('add_text_sample', {
        labId,
        name: 'Good',
        content: 'print(1)',
        expectedScore: 5,
      })
    ).sampleId;
  });

  // Undoes what a test stubbed, even one that failed, but keeps the storage folder
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv('STORAGE_DIR', root);
  });

  afterAll(async () => {
    await client.close();
    vi.restoreAllMocks();
    await t.close();
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  describe('guides and settings', () => {
    it('serves the guides as resources too', async () => {
      const { resources } = await client.listResources();
      expect(resources.map((r) => r.uri)).toContain(
        'stepladder://docs/overview',
      );
      const read = await client.readResource({
        uri: 'stepladder://docs/overview',
      });
      const [content] = read.contents as { text: string; mimeType: string }[];
      expect(content.mimeType).toBe('text/markdown');
      expect(content.text.length).toBeGreaterThan(100);
    });

    it('lists the guides when asked for one that does not exist', async () => {
      expect(await errorOf('get_grading_guide', { topic: 'nope' })).toContain(
        'Topics: ',
      );
    });

    it('lists images with the platform limits, and saved configs', async () => {
      const images = await json<{
        images: unknown[];
        limits: Record<string, number>;
      }>('list_grader_images');
      expect(images.images.length).toBeGreaterThan(0);
      expect(images.limits.maxTimeoutSeconds).toBeGreaterThan(0);
      const configs = await json<Record<string, unknown>[]>(
        'list_grader_configs',
      );
      expect(Object.keys(configs[0]).sort()).toEqual([
        'command',
        'description',
        'id',
        'image',
        'name',
      ]);
    });

    it('links to the web app at its public address', () => {
      vi.stubEnv('PUBLIC_APP_URL', 'https://steps.example.edu/ ');
      expect(appUrl()).toBe('https://steps.example.edu');
      vi.stubEnv('PUBLIC_APP_URL', undefined);
      vi.stubEnv('CORS_ORIGIN', 'https://a.example.edu,https://b.example.edu');
      expect(appUrl()).toBe('https://a.example.edu');
    });
  });

  describe('labs and samples', () => {
    it('lists and deletes labs', async () => {
      const ids = async () =>
        (await json<{ id: number }[]>('list_labs')).map((lab) => lab.id);
      expect(await ids()).toContain(labId);
      expect((await call('delete_lab', { labId })).text).toBe(
        `Lab ${labId} deleted.`,
      );
      expect(await ids()).not.toContain(labId);
      expect(await errorOf('get_lab', { labId })).toContain('not found');
    });

    it('changes and deletes a sample', async () => {
      expect(
        await json('update_sample', {
          labId,
          sampleId,
          name: 'Better',
          expectedScore: null,
          content: 'print(2)',
        }),
      ).toEqual({ sampleId, name: 'Better', expectedScore: null });
      const row = await fork().findOneOrFail(LabSample, { id: sampleId });
      expect(row.textContent).toBe('print(2)');

      expect((await call('delete_sample', { labId, sampleId })).text).toBe(
        `Sample ${sampleId} deleted.`,
      );
      expect(await fork().count(LabSample, { id: sampleId })).toBe(0);
    });

    it('needs a name for a sample upload link', async () => {
      expect(
        await errorOf('create_upload_link', { labId, kind: 'sample' }),
      ).toContain('sampleName');
    });

    it('refuses grader files outside the grader folder', async () => {
      expect(
        await errorOf('push_grader', {
          labId,
          files: [{ path: '../escape.sh', content: 'x' }],
        }),
      ).toContain('../escape.sh');
    });
  });

  describe('runs', () => {
    it('comes back with unfinished runs when the wait is over', async () => {
      const started = await json<{
        summary: Record<string, number>;
        runs: { runId: number; status: string }[];
      }>('run_samples', { labId, waitSeconds: 1 });
      expect(started.summary).toMatchObject({ runs: 1, stillRunning: 1 });
      expect(started.runs[0].status).toBe('QUEUED');
      const listed = await json<{ id: number }[]>('list_runs', {
        labId,
        sampleId,
      });
      expect(listed.map((run) => run.id)).toEqual([started.runs[0].runId]);
    });

    it('waits for a run and compares its score with the expected one', async () => {
      const runId = await addRun({
        status: GradingStatusEnum.RUNNING,
        finishedAt: null,
      });
      const waiting = json<Record<string, unknown>>('get_run', {
        labId,
        runId,
        waitSeconds: 20,
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      await fork().nativeUpdate(
        LabRun,
        { id: runId },
        {
          status: GradingStatusEnum.GRADED,
          score: 5,
          feedbackHtml: '<p>Nice</p>',
          finishedAt: new Date(),
        },
      );
      expect(await waiting).toMatchObject({
        runId,
        status: 'GRADED',
        score: 5,
        expectedScore: 5,
        matchesExpected: true,
        feedback: 'Nice',
      });
    });

    it("pages through each of a run's outputs", async () => {
      const runId = await addRun({
        stdout: 'abcdef',
        stdoutTruncated: true,
        stderr: 'warned',
        report: 'for staff',
        rawOutput: '{"score":5}',
        errorDetail: 'stack',
      });
      const read = (stream: string, over: object = {}) =>
        json<{ text: string; savedOutputWasCapped: boolean }>(
          'get_run_output',
          { labId, runId, stream, ...over },
        );
      const page = await read('stdout', { offset: 2, limit: 3 });
      expect(JSON.stringify(page)).toContain('cde');
      expect(JSON.stringify(page)).not.toContain('abc');
      expect(page.savedOutputWasCapped).toBe(true);
      const contents = await Promise.all(
        ['stderr', 'report', 'raw_output', 'error_detail'].map((s) => read(s)),
      );
      expect(contents.every((c) => !c.savedOutputWasCapped)).toBe(true);
      const all = JSON.stringify(contents);
      for (const text of ['warned', 'for staff', 'score', 'stack']) {
        expect(all).toContain(text);
      }
    });

    it("finds the log of a run's image build", async () => {
      expect(
        (await call('get_build_log', { labId, runId: await addRun() })).text,
      ).toContain('no setup or build image');

      const em = fork();
      const build = em.create(GraderImageBuild, {
        tag: `stepladder-setup:tools-${labId}`,
        kind: GraderImageKindEnum.SETUP,
        parentTag: 'x',
        dockerfile: 'FROM x',
        status: GraderImageBuildStatusEnum.FAILED,
        error: 'apt failed',
        log: 'E: no such package',
        queuedAt: new Date(Date.now() - 60_000),
      });
      await em.persist(build).flush();
      const expected = {
        kind: 'SETUP',
        status: 'FAILED',
        error: 'apt failed',
        log: 'E: no such package',
      };
      const byId = await addRun({ imageBuild: build });
      expect(await json('get_build_log', { labId, runId: byId })).toMatchObject(
        expected,
      );
      const byTag = await addRun({ imageTag: build.tag });
      expect(
        await json('get_build_log', { labId, runId: byTag }),
      ).toMatchObject(expected);
      // The tag was rebuilt after this run ended, so that log isn't this run's
      const before = await addRun({
        imageTag: build.tag,
        finishedAt: new Date(Date.now() - 120_000),
      });
      expect(
        (await call('get_build_log', { labId, runId: before })).text,
      ).toContain('build record is gone');
    });
  });

  it('reads and compares the workspace before and after a run', async () => {
    const runId = await addRun({
      checkpoints: [
        { name: 'before', bytes: 1, truncated: false },
        { name: 'after', bytes: 1, truncated: false },
      ],
    });
    await fs.mkdir(getLabRunDir(runId), { recursive: true });
    await fs.writeFile(
      checkpointPath(runId, 'before'),
      await tarGz({ 'student/a.py': 'x = 1\n', 'teachers/run.sh': 'go' }),
    );
    await fs.writeFile(
      checkpointPath(runId, 'after'),
      await tarGz({ 'student/a.py': 'x = 2\n', 'out/out.json': '{}' }),
    );

    const all = await json<{ entries: { path: string }[] }>(
      'list_checkpoint_files',
      { labId, runId, checkpoint: 'before' },
    );
    expect(all.entries.map((e) => e.path)).toEqual(
      expect.arrayContaining(['student/a.py', 'teachers/run.sh']),
    );
    const under = await json<{ entries: { path: string }[] }>(
      'list_checkpoint_files',
      { labId, runId, checkpoint: 'before', under: '/student/' },
    );
    expect(under.entries.map((e) => e.path)).toContain('student/a.py');
    expect(under.entries.map((e) => e.path)).not.toContain('teachers/run.sh');

    const file = await json<{ path: string; binary: boolean }>(
      'read_checkpoint_file',
      {
        labId,
        runId,
        checkpoint: 'after',
        path: '/workspace/student/a.py',
      },
    );
    expect(file).toMatchObject({ path: 'student/a.py', binary: false });
    expect(JSON.stringify(file)).toContain('x = 2');

    const diff = await json<{ changes: { path: string }[] }>(
      'diff_checkpoints',
      { labId, runId },
    );
    expect(diff.changes.map((c) => c.path)).toEqual(
      expect.arrayContaining([
        'student/a.py',
        'teachers/run.sh',
        'out/out.json',
      ]),
    );
    const one = await call('diff_checkpoints', {
      labId,
      runId,
      path: 'student/a.py',
    });
    expect(one.text).toContain('-x = 1');
    expect(one.text).toContain('+x = 2');
  });

  describe('shells', () => {
    const update = (id: number, data: Partial<SandboxSession>) =>
      fork().nativeUpdate(SandboxSession, { id }, data);

    const startShell = async (over: object = {}) => {
      onSandboxCall = async (action, id) => {
        if (action === 'start') {
          await update(id, { status: SandboxSessionStatusEnum.READY });
        }
      };
      return json<{ sessionId: number; status: string; stage: string }>(
        'start_shell',
        { labId, sampleId, ...over },
      );
    };

    it('waits for a shell to be ready, then ends it', async () => {
      const shell = await startShell({ stage: 'SETUP' });
      expect(shell).toMatchObject({
        status: 'READY',
        stage: 'SETUP',
        sample: { id: sampleId, name: 'Good' },
      });
      const { sessionId } = shell;
      expect(await json('get_shell', { sessionId })).toMatchObject({
        sessionId,
        status: 'READY',
      });
      expect(await json('end_shell', { sessionId })).toMatchObject({
        status: 'ENDED',
        endReason: 'USER',
      });
      expect(sandboxCalls).toEqual(['start', 'end']);
    });

    it('says when a shell is still getting ready, or failed', async () => {
      const slow = await json<{ status: string; note: string }>('start_shell', {
        labId,
        sampleId,
        waitSeconds: 1,
      });
      expect(slow.status).toBe('STARTING');
      expect(slow.note).toContain('get_shell');

      onSandboxCall = async (action, id) => {
        if (action !== 'start') return;
        await update(id, {
          status: SandboxSessionStatusEnum.ENDED,
          endReason: SandboxSessionEndReasonEnum.ERROR,
          error: 'The setup command failed',
        });
      };
      expect(await json('start_shell', { labId, sampleId })).toMatchObject({
        status: 'ENDED',
        endReason: 'ERROR',
        error: 'The setup command failed',
      });
    });

    it('moves a shell to another step and resets it', async () => {
      const { sessionId } = await startShell();
      await update(sessionId, { setupImageTag: 'stepladder-setup:any' });
      onSandboxCall = async (action, id) => {
        if (action === 'stage/SETUP') {
          await update(id, { stage: SandboxStageEnum.SETUP });
        }
      };
      expect(
        await json('change_stage', { sessionId, stage: 'SETUP' }),
      ).toMatchObject({ stage: 'SETUP', status: 'READY' });
      expect(await json('reset_shell', { sessionId })).toMatchObject({
        sessionId,
        status: 'READY',
      });
      expect(sandboxCalls).toEqual(['start', 'stage/SETUP', 'reset']);
    });

    it("runs the grader in a shell and returns that run's result", async () => {
      const { sessionId } = await startShell();
      onSandboxCall = async (action, id) => {
        if (action !== 'stage/RUN') return;
        const runId = await addRun({ score: 2 });
        const em = fork();
        const session = await em.findOneOrFail(SandboxSession, { id });
        session.lastRun = em.getReference(LabRun, runId);
        session.stage = SandboxStageEnum.RUN;
        await em.flush();
      };
      const result = await json<{
        shell: { lastRunId: number };
        run: Record<string, unknown>;
      }>('change_stage', { sessionId, stage: 'RUN' });
      expect(result.run).toMatchObject({
        runId: result.shell.lastRunId,
        score: 2,
        matchesExpected: false,
      });
    });

    it("reads the logs of a shell's images", async () => {
      const { sessionId } = await startShell();
      expect(await json('get_shell_build_logs', { sessionId })).toEqual({
        setup: null,
        build: null,
      });
      const em = fork();
      const tag = `stepladder-setup:shell-${sessionId}`;
      await em
        .persist(
          em.create(GraderImageBuild, {
            tag,
            kind: GraderImageKindEnum.SETUP,
            parentTag: 'x',
            dockerfile: 'FROM x',
            status: GraderImageBuildStatusEnum.READY,
            log: 'Step 1/2',
          }),
        )
        .flush();
      await update(sessionId, { setupImageTag: tag });
      expect(await json('get_shell_build_logs', { sessionId })).toMatchObject({
        setup: { tag, status: 'READY', log: 'Step 1/2' },
        build: null,
      });
    });
  });
});
