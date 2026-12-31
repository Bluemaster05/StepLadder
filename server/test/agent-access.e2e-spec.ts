import { Server } from 'net';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createTestApp, type TestApp } from './helpers/app';
import { anonymous, csrf, loginAs, type Agent } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { ApiToken } from '../src/agent-access/entities/api-token.entity';
import { PlatformSettings } from '../src/grader-configs/entities/platform-settings.entity';
import { Lab } from '../src/labs/entities/lab.entity';
import { LabRun } from '../src/labs/entities/lab-run.entity';
import { SandboxSession } from '../src/labs/entities/sandbox-session.entity';
import { SandboxSessionStatusEnum } from '../src/labs/enums/sandboxSession.enum';
import { SandboxClient } from '../src/labs/sandboxClient';

interface CreatedToken {
  id: number;
  token: string;
  prefix: string;
}

interface ToolText {
  isError: boolean;
  text: string;
}

// Agents reach the playground with access tokens over MCP. The sandbox and run workers
// aren't running here: runs stay queued, and the sandbox client is stubbed.
describe('Agent access (e2e)', () => {
  let t: TestApp;
  let baseUrl: string;
  let teacher: Agent;
  let otherTeacher: Agent;
  let admin: Agent;
  let student: Agent;
  const clients: Client[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    await t.app.listen(0, '127.0.0.1');
    const server: unknown = t.app.getHttpServer();
    const address = server instanceof Server ? server.address() : null;
    if (!address || typeof address === 'string') {
      throw new Error('The test app is not listening on a port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    const em = t.orm.em.fork();
    const [teacherUser, otherUser, adminUser, studentUser] = await Promise.all([
      seedUser(em, Role.TEACHER, 'agent.teacher'),
      seedUser(em, Role.TEACHER, 'agent.other'),
      seedUser(em, Role.PLATFORM_ADMIN, 'agent.admin'),
      seedUser(em, Role.STUDENT, 'agent.student'),
    ]);
    teacher = await loginAs(t.app, teacherUser.email);
    otherTeacher = await loginAs(t.app, otherUser.email);
    admin = await loginAs(t.app, adminUser.email);
    student = await loginAs(t.app, studentUser.email);
  });

  afterEach(async () => {
    await t.orm.em
      .fork()
      .nativeUpdate(PlatformSettings, {}, { agentAccessEnabled: true });
  });

  afterAll(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await t.close();
  });

  const makeToken = async (agent: Agent = teacher, name = 'Claude Code') =>
    (
      await agent
        .post('/api/agent-access/tokens')
        .set('X-CSRF-Token', await csrf(agent))
        .send({ name, expiresInDays: 30 })
        .expect(201)
    ).body as CreatedToken;

  const connect = async (token: string) => {
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${baseUrl}/api/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    clients.push(client);
    return client;
  };

  const call = async (
    client: Client,
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<ToolText> => {
    const result = await client.callTool({ name, arguments: args });
    const content = Array.isArray(result.content) ? result.content : [];
    const text = content
      .map((part: unknown) =>
        typeof part === 'object' &&
        part !== null &&
        'text' in part &&
        typeof part.text === 'string'
          ? part.text
          : '',
      )
      .join('');
    return { isError: result.isError === true, text };
  };

  const json = <T>(result: ToolText): T => {
    if (result.isError) throw new Error(result.text);
    return JSON.parse(result.text) as T;
  };

  /** A raw MCP request, for checking the HTTP answer itself. */
  const rawList = (token?: string) => {
    const req = anonymous(t.app)
      .post('/api/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  describe('tokens', () => {
    it('lets a teacher make, list and revoke tokens; the token is shown once', async () => {
      const created = await makeToken(teacher, 'Laptop');
      expect(created.token).toMatch(/^slp_/);
      expect(created.token.startsWith(created.prefix)).toBe(true);

      const info = (await teacher.get('/api/agent-access').expect(200))
        .body as {
        tokens: { id: number; name: string; active: boolean }[];
        mcpUrl: string;
      };
      const listed = info.tokens.find((token) => token.id === created.id);
      expect(listed).toMatchObject({ name: 'Laptop', active: true });
      expect(JSON.stringify(info)).not.toContain(created.token);
      expect(info.mcpUrl).toMatch(/\/api\/mcp$/);

      // Stored hashed
      const row = await t.orm.em.fork().findOneOrFail(ApiToken, created.id);
      expect(row.tokenHash).not.toContain(created.token);

      await teacher
        .post(`/api/agent-access/tokens/${created.id}/revoke`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(201);
      await rawList(created.token).expect(401);
    });

    it('keeps tokens to teachers and to their owner', async () => {
      await student.get('/api/agent-access').expect(403);
      const created = await makeToken(teacher);
      await otherTeacher
        .post(`/api/agent-access/tokens/${created.id}/revoke`)
        .set('X-CSRF-Token', await csrf(otherTeacher))
        .expect(404);
    });

    it('refuses an unknown lifetime', async () => {
      await teacher
        .post('/api/agent-access/tokens')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ name: 'x', expiresInDays: 7 })
        .expect(400);
    });
  });

  describe('MCP sign-in', () => {
    it('refuses requests without a valid, current token', async () => {
      await rawList().expect(401);
      await rawList('slp_not-a-real-token').expect(401);

      const expired = await makeToken();
      await t.orm.em
        .fork()
        .nativeUpdate(
          ApiToken,
          { id: expired.id },
          { expiresAt: new Date(Date.now() - 1000) },
        );
      const res = await rawList(expired.token).expect(401);
      expect(JSON.stringify(res.body)).toContain('expired');
    });

    it('stops every token when an admin turns agent access off', async () => {
      const created = await makeToken();
      await rawList(created.token).expect(200);
      await admin
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ agentAccessEnabled: false })
        .expect(200);
      const res = await rawList(created.token).expect(401);
      expect(JSON.stringify(res.body)).toContain('turned agent access off');
    });

    it('needs no CSRF token or cookie', async () => {
      const created = await makeToken();
      const res = await rawList(created.token).expect(200);
      expect(res.text).toContain('push_grader');
    });
  });

  describe('MCP tools', () => {
    let client: Client;
    let tokenName: string;

    beforeAll(async () => {
      const created = await makeToken(teacher, 'Agent under test');
      tokenName = 'Agent under test';
      client = await connect(created.token);
    });

    it('lists the tools and guides', async () => {
      const tools = (await client.listTools()).tools.map((tool) => tool.name);
      expect(tools).toEqual(
        expect.arrayContaining([
          'get_grading_guide',
          'create_lab',
          'update_lab',
          'push_grader',
          'create_upload_link',
          'run_samples',
          'check_grader',
          'get_run_output',
          'start_shell',
          'shell_exec',
        ]),
      );
      const resources = (await client.listResources()).resources.map(
        (r) => r.uri,
      );
      expect(resources).toContain('stepladder://docs/pipeline');
      expect(resources).toContain('stepladder://docs/submission');
      const guide = await call(client, 'get_grading_guide', {
        topic: 'config',
      });
      expect(guide.text).toContain('Approved images');
      expect(
        (await call(client, 'get_grading_guide', { topic: 'nope' })).isError,
      ).toBe(true);
    });

    it('builds a lab: settings, grader, samples, runs', async () => {
      const lab = json<{ id: number; settings: { timeoutSeconds: number } }>(
        await call(client, 'create_lab', { name: 'Agent lab' }),
      );

      // Errors come back as a list the agent can act on
      const bad = await call(client, 'update_lab', {
        labId: lab.id,
        settings: { timeoutSeconds: 999999, outputFilePath: '../x.json' },
      });
      expect(bad.isError).toBe(true);
      expect(bad.text).toContain('platform maximum');
      expect(bad.text).toContain('..');

      const updated = json<{
        totalPoints: number;
        settings: { timeoutSeconds: number };
      }>(
        await call(client, 'update_lab', {
          labId: lab.id,
          totalPoints: 20,
          settings: { timeoutSeconds: 45 },
        }),
      );
      expect(updated).toMatchObject({
        totalPoints: 20,
        settings: { timeoutSeconds: 45 },
      });

      // Bigger than the API's default 100 KB body limit
      const pushed = await call(client, 'push_grader', {
        labId: lab.id,
        files: [
          { path: 'run.sh', content: 'python3 teachers/grade.py\n' },
          { path: 'data/big.txt', content: 'x'.repeat(400 * 1024) },
        ],
      });
      expect(pushed.isError).toBe(false);
      expect(
        (
          await call(client, 'push_grader', {
            labId: lab.id,
            files: [{ path: '../x', content: '' }],
          })
        ).isError,
      ).toBe(true);

      const sample = json<{ sampleId: number }>(
        await call(client, 'add_text_sample', {
          labId: lab.id,
          name: 'Right',
          content: '404',
          expectedScore: 20,
        }),
      );
      const view = json<{
        hasGrader: boolean;
        samples: { id: number; expectedScore: number }[];
      }>(await call(client, 'get_lab', { labId: lab.id }));
      expect(view.hasGrader).toBe(true);
      expect(view.samples).toEqual([
        expect.objectContaining({ id: sample.sampleId, expectedScore: 20 }),
      ]);

      const runs = json<{
        runs: { runId: number; status: string; expectedScore: number }[];
      }>(await call(client, 'run_samples', { labId: lab.id, waitSeconds: 0 }));
      expect(runs.runs).toEqual([
        expect.objectContaining({ status: 'QUEUED', expectedScore: 20 }),
      ]);
      const row = await t.orm.em
        .fork()
        .findOneOrFail(LabRun, runs.runs[0].runId);
      expect(row.agentName).toBe(tokenName);
      expect(row.isolated).toBe(true);

      // Asking for one container works, and the check never uses one
      const together = json<{ runs: { runId: number; isolated: boolean }[] }>(
        await call(client, 'run_samples', {
          labId: lab.id,
          isolated: false,
          waitSeconds: 0,
        }),
      );
      expect(together.runs[0].isolated).toBe(false);

      // The teacher's choice for the lab is the default
      const setSingleContainer = (singleContainer: boolean) =>
        t.orm.em.fork().nativeUpdate(Lab, { id: lab.id }, { singleContainer });
      await setSingleContainer(true);
      const asChosen = json<{ runs: { isolated: boolean }[] }>(
        await call(client, 'run_samples', { labId: lab.id, waitSeconds: 0 }),
      );
      expect(asChosen.runs[0].isolated).toBe(false);
      await setSingleContainer(false);
      const checking = json<{
        graderCheck: unknown;
        runs: { runId: number }[];
      }>(
        await call(client, 'check_grader', {
          labId: lab.id,
          sampleId: sample.sampleId,
          waitSeconds: 0,
        }),
      );
      expect(checking.graderCheck).toBeNull();
      const check = await t.orm.em
        .fork()
        .findOneOrFail(LabRun, checking.runs[0].runId);
      expect(check).toMatchObject({
        isCheck: true,
        isolated: true,
        agentName: tokenName,
      });
    });

    it("can't reach another teacher's lab", async () => {
      const theirs = (
        await otherTeacher
          .post('/api/labs')
          .set('X-CSRF-Token', await csrf(otherTeacher))
          .send({ name: 'Not yours' })
          .expect(201)
      ).body as { id: number };
      const result = await call(client, 'get_lab', { labId: theirs.id });
      expect(result.isError).toBe(true);
      expect(result.text).toContain('not found');
      expect(
        (
          await call(client, 'create_upload_link', {
            labId: theirs.id,
            kind: 'grader',
          })
        ).isError,
      ).toBe(true);
    });

    it('uploads through a one-time link', async () => {
      const lab = json<{ id: number }>(
        await call(client, 'create_lab', { name: 'Upload lab' }),
      );
      const link = json<{ url: string; command: string }>(
        await call(client, 'create_upload_link', {
          labId: lab.id,
          kind: 'sample',
          sampleName: 'Zipped',
          expectedScore: 3,
        }),
      );
      expect(link.command).toContain('curl');
      const path = new URL(link.url).pathname;
      const zip = Buffer.from(zipSync({ 'main.py': strToU8('print(1)\n') }));

      // No cookie, no CSRF token: the link is the permission
      await anonymous(t.app)
        .post(path)
        .attach('file', zip, 'sample.zip')
        .expect(200);
      await anonymous(t.app)
        .post(path)
        .attach('file', zip, 'sample.zip')
        .expect(410);
      await anonymous(t.app)
        .post('/api/agent-uploads/forged.code')
        .attach('file', zip, 'sample.zip')
        .expect(410);

      const view = json<{
        samples: { name: string; kind: string; expectedScore: number }[];
      }>(await call(client, 'get_lab', { labId: lab.id }));
      expect(view.samples).toEqual([
        expect.objectContaining({
          name: 'Zipped',
          kind: 'ZIP',
          expectedScore: 3,
        }),
      ]);

      // A grader link takes only a zip
      const graderLink = json<{ url: string }>(
        await call(client, 'create_upload_link', {
          labId: lab.id,
          kind: 'grader',
        }),
      );
      await anonymous(t.app)
        .post(new URL(graderLink.url).pathname)
        .attach('file', Buffer.from('not a zip'), 'grader.txt')
        .expect(400);
    });

    it('stops upload links when their token is revoked or agent access is off', async () => {
      const own = await makeToken(teacher, 'Short-lived');
      const ownClient = await connect(own.token);
      const lab = json<{ id: number }>(
        await call(ownClient, 'create_lab', { name: 'Revoked links' }),
      );
      const linkPath = async () =>
        new URL(
          json<{ url: string }>(
            await call(ownClient, 'create_upload_link', {
              labId: lab.id,
              kind: 'sample',
              sampleName: 'Late',
            }),
          ).url,
        ).pathname;
      const zip = Buffer.from(zipSync({ 'main.py': strToU8('print(1)\n') }));

      const beforeSwitch = await linkPath();
      const beforeRevoke = await linkPath();
      await ownClient.close();

      await admin
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ agentAccessEnabled: false })
        .expect(200);
      const off = await anonymous(t.app)
        .post(beforeSwitch)
        .attach('file', zip, 'sample.zip')
        .expect(410);
      expect(JSON.stringify(off.body)).toContain('turned agent access off');
      await admin
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ agentAccessEnabled: true })
        .expect(200);

      await teacher
        .post(`/api/agent-access/tokens/${own.id}/revoke`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(201);
      const revoked = await anonymous(t.app)
        .post(beforeRevoke)
        .attach('file', zip, 'sample.zip')
        .expect(410);
      expect(JSON.stringify(revoked.body)).toContain('revoked');
    });

    it('runs commands in a shell through the sandbox', async () => {
      const lab = json<{ id: number }>(
        await call(client, 'create_lab', { name: 'Shell lab' }),
      );
      await call(client, 'push_grader', {
        labId: lab.id,
        files: [{ path: 'run.sh', content: 'true\n' }],
      });
      const sample = json<{ sampleId: number }>(
        await call(client, 'add_text_sample', {
          labId: lab.id,
          name: 'S',
          content: 'x',
        }),
      );

      const sandbox = t.app.get(SandboxClient);
      const callSpy = vi.spyOn(sandbox, 'call').mockResolvedValue({});
      const execSpy = vi.spyOn(sandbox, 'exec').mockResolvedValue({
        exitCode: 0,
        timedOut: false,
        durationMs: 5,
        stdout: 'hello\n',
        stdoutTruncated: false,
        stderr: '',
        stderrTruncated: false,
      });
      try {
        const shell = json<{ sessionId: number; status: string }>(
          await call(client, 'start_shell', {
            labId: lab.id,
            sampleId: sample.sampleId,
            waitSeconds: 0,
          }),
        );
        expect(shell.status).toBe('STARTING');
        const row = await t.orm.em
          .fork()
          .findOneOrFail(SandboxSession, shell.sessionId);
        expect(row.agentName).toBe(tokenName);

        // Not ready yet
        expect(
          (
            await call(client, 'shell_exec', {
              sessionId: shell.sessionId,
              command: 'ls',
            })
          ).isError,
        ).toBe(true);

        await t.orm.em
          .fork()
          .nativeUpdate(
            SandboxSession,
            { id: shell.sessionId },
            { status: SandboxSessionStatusEnum.READY },
          );
        const result = json<{ exitCode: number; stdout: string }>(
          await call(client, 'shell_exec', {
            sessionId: shell.sessionId,
            command: 'echo hello',
            timeoutSeconds: 5,
          }),
        );
        expect(result).toMatchObject({ exitCode: 0, stdout: 'hello\n' });
        expect(execSpy).toHaveBeenCalledWith(
          shell.sessionId,
          expect.any(Number),
          'echo hello',
          5,
        );
        expect(callSpy).toHaveBeenCalledWith(
          'start',
          shell.sessionId,
          expect.any(Number),
        );
      } finally {
        callSpy.mockRestore();
        execSpy.mockRestore();
      }
    });
  });

  describe('agent activity', () => {
    interface ActivityCall {
      id: number;
      tool: string;
      ok: boolean | null;
      tokenName: string;
      args: unknown;
      result: string | null;
    }

    /** The lab's activity, waiting briefly for replies to be recorded (they're saved just after). */
    const activity = async (
      labId: number,
      done: (calls: ActivityCall[]) => boolean,
    ) => {
      for (let i = 0; i < 20; i++) {
        const body = (
          await teacher
            .get(`/api/agent-access/labs/${labId}/activity`)
            .expect(200)
        ).body as { items: ActivityCall[] };
        if (done(body.items)) return body.items;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('The activity never showed the calls');
    };

    it("records each tool call in its lab, for that lab's owner", async () => {
      const created = await makeToken(teacher, 'Watched agent');
      const client = await connect(created.token);
      const lab = json<{ id: number }>(
        await call(client, 'create_lab', { name: 'Watched lab' }),
      );
      await call(client, 'get_lab', { labId: lab.id });
      const bad = await call(client, 'update_lab', {
        labId: lab.id,
        settings: { timeoutSeconds: 999999 },
      });
      expect(bad.isError).toBe(true);
      // Not about a lab: not in any lab's activity
      await call(client, 'get_grading_guide', { topic: 'overview' });

      const calls = await activity(
        lab.id,
        (items) => items.length === 3 && items.every((c) => c.ok !== null),
      );
      expect(calls.map((c) => [c.tool, c.ok])).toEqual([
        ['update_lab', false],
        ['get_lab', true],
        ['create_lab', true],
      ]);
      expect(calls[0]).toMatchObject({
        tokenName: 'Watched agent',
        args: { labId: lab.id },
      });
      expect(calls[0].result).toContain('platform maximum');

      // Polling for newer calls, and refreshing ones still shown as running
      const newest = calls[0].id;
      const later = (
        await teacher
          .get(
            `/api/agent-access/labs/${lab.id}/activity?after=${newest}&refresh=${calls[1].id}`,
          )
          .expect(200)
      ).body as { items: ActivityCall[]; updated: ActivityCall[] };
      expect(later.items).toEqual([]);
      expect(later.updated.map((c) => c.id)).toEqual([calls[1].id]);

      // Paging back: only calls older than the last one shown
      const older = await teacher
        .get(`/api/agent-access/labs/${lab.id}/activity?before=${calls[1].id}`)
        .expect(200);
      expect(older.body).toMatchObject({
        items: [{ id: calls[2].id }],
        hasMore: false,
      });

      await otherTeacher
        .get(`/api/agent-access/labs/${lab.id}/activity`)
        .expect(404);
    });

    it('records uploads made with a one-time link', async () => {
      const created = await makeToken(teacher, 'Uploading agent');
      const client = await connect(created.token);
      const lab = json<{ id: number }>(
        await call(client, 'create_lab', { name: 'Upload watch' }),
      );
      const link = json<{ url: string }>(
        await call(client, 'create_upload_link', {
          labId: lab.id,
          kind: 'sample',
          sampleName: 'Zip',
        }),
      );
      await anonymous(t.app)
        .post(new URL(link.url).pathname)
        .attach(
          'file',
          Buffer.from(zipSync({ 'a.py': strToU8('1') })),
          'sample.zip',
        )
        .expect(200);
      const calls = await activity(lab.id, (items) =>
        items.some((c) => c.tool === 'upload sample'),
      );
      expect(calls[0]).toMatchObject({
        tool: 'upload sample',
        ok: true,
        tokenName: 'Uploading agent',
        args: { fileName: 'sample.zip' },
      });
    });
  });

  describe('guides and starter kit', () => {
    it('serves the guides as markdown', async () => {
      const config = await anonymous(t.app)
        .get('/api/agent-docs/config.md')
        .expect(200);
      expect(config.headers['content-type']).toContain('text/markdown');
      expect(config.text).toContain('Approved images');
      const index = await anonymous(t.app)
        .get('/api/agent-docs/llms.txt')
        .expect(200);
      expect(index.text).toContain('/api/agent-docs/pipeline.md');
      expect(index.text).toContain('/api/agent-docs/submission.md');
      const guide = await anonymous(t.app)
        .get('/api/agent-docs/submission.md')
        .expect(200);
      expect(guide.text).toContain('Never run, import, compile or load');
      await anonymous(t.app).get('/api/agent-docs/secrets').expect(404);
    });

    it("downloads a lab's starter kit for its owner only", async () => {
      const lab = (
        await teacher
          .post('/api/labs')
          .set('X-CSRF-Token', await csrf(teacher))
          .send({ name: 'Kit lab' })
          .expect(201)
      ).body as { id: number };
      const res = await teacher
        .get(`/api/agent-access/labs/${lab.id}/kit`)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-disposition']).toContain(
        'stepladder-kit-lab',
      );
      const files = unzipSync(new Uint8Array(res.body as Buffer));
      expect(strFromU8(files['AGENTS.md'])).toContain(`lab **${lab.id}**`);
      await otherTeacher
        .get(`/api/agent-access/labs/${lab.id}/kit`)
        .expect(404);
    });
  });
});
