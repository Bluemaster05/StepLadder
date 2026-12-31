import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import type { Mock } from 'vitest';
import type { HttpAdapterHost } from '@nestjs/core';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { EntityManager } from '@mikro-orm/postgresql';
import { WebSocket } from 'ws';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { SandboxClient } from '../labs/sandboxClient';
import { SandboxShellProxy } from '../labs/sandboxShellProxy';
import { SandboxSessionsService } from '../labs/sandbox-sessions.service';
import { signTicket, TICKET_HEADER } from '../labs/sandboxTicket';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
  ShellContainerEnum,
} from '../labs/enums/sandboxSession.enum';
import { Role } from '../users/enums/role.enum';
import { stub } from '../test-utils/stub';
import { parseExecBody, SandboxServer } from './sandbox-server.service';
import { SessionManager, SessionStateError } from './session-manager.service';

const ORIGIN = 'http://localhost:3000';
const SECRET = 'jwt-secret';

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

// The API's client and terminal proxy talking to the sandbox's server over real sockets.
// Only the sessions behind each side are stubbed.
describe('SandboxServer with SandboxClient and SandboxShellProxy', () => {
  let port: number;
  let server: SandboxServer;
  let client: SandboxClient;
  let sessions: Record<
    'start' | 'changeStage' | 'reset' | 'exec' | 'end',
    ReturnType<typeof vi.fn>
  > & { attachShell: Mock<SessionManager['attachShell']> };

  beforeEach(async () => {
    port = await freePort();
    vi.stubEnv('SANDBOX_HOST', '127.0.0.1');
    vi.stubEnv('SANDBOX_PORT', String(port));
    vi.stubEnv('SANDBOX_SECRET', '');
    vi.stubEnv('JWT_SECRET', SECRET);
    vi.stubEnv('CORS_ORIGIN', ORIGIN);
    sessions = {
      start: vi.fn(),
      changeStage: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn().mockResolvedValue(undefined),
      exec: vi.fn().mockResolvedValue({ exitCode: 0 }),
      end: vi.fn().mockResolvedValue(undefined),
      attachShell: vi.fn(),
    };
    server = new SandboxServer(stub<SessionManager>(sessions));
    server.onApplicationBootstrap();
    client = new SandboxClient();
    // Listening once it answers anything at all
    await vi.waitFor(() => fetch(`http://127.0.0.1:${port}/`));
  });

  afterEach(() => {
    server.onModuleDestroy();
    vi.unstubAllEnvs();
  });

  describe('actions', () => {
    it('reach the session they are for', async () => {
      await client.call('start', 7, 1);
      await client.call(`stage/${SandboxStageEnum.BUILD}`, 7, 1);
      await client.call('reset', 7, 1);
      await client.call('end', 7, 1);
      expect(await client.exec(7, 1, 'ls', 5)).toEqual({ exitCode: 0 });
      expect(sessions.start).toHaveBeenCalledWith(7);
      expect(sessions.changeStage).toHaveBeenCalledWith(
        7,
        SandboxStageEnum.BUILD,
      );
      expect(sessions.reset).toHaveBeenCalledWith(7);
      expect(sessions.end).toHaveBeenCalledWith(
        7,
        SandboxSessionEndReasonEnum.USER,
      );
      expect(sessions.exec).toHaveBeenCalledWith(7, 'ls', 5);
    });

    it('pass on why a session refused, but not what broke', async () => {
      sessions.reset.mockRejectedValue(new SessionStateError('Still busy'));
      await expect(client.call('reset', 7, 1)).rejects.toThrow(
        new ConflictException('Still busy'),
      );
      sessions.reset.mockRejectedValue(new Error('secret path'));
      await expect(client.call('reset', 7, 1)).rejects.toThrow(
        new ServiceUnavailableException('The sandbox failed'),
      );
    });

    it('say so when the sandbox is not running', async () => {
      vi.stubEnv('SANDBOX_PORT', String(await freePort()));
      await expect(client.call('start', 7, 1)).rejects.toThrow(
        "sandbox isn't running",
      );
    });

    it("say it's busy, not stopped, when the sandbox answers too late", async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
        new DOMException('The operation timed out', 'TimeoutError'),
      );
      await expect(client.call('end', 7, 1)).rejects.toThrow('sandbox is busy');
    });

    it('need a ticket for that session and a known route', async () => {
      const post = (path: string, ticket?: string, body?: string) =>
        fetch(`http://127.0.0.1:${port}${path}`, {
          method: 'POST',
          headers: ticket ? { [TICKET_HEADER]: ticket } : {},
          body,
        }).then((res) => res.status);
      expect(await post('/sessions/7/reset')).toBe(401);
      expect(await post('/sessions/7/reset', signTicket(8, 1))).toBe(401);
      expect(await post('/sessions/7/destroy', signTicket(7, 1))).toBe(404);
      expect(sessions.reset).not.toHaveBeenCalled();

      const exec = (body: string) =>
        post('/sessions/7/exec', signTicket(7, 1), body);
      expect(await exec('not json')).toBe(400);
      expect(await exec('{"command":" ","timeoutSeconds":5}')).toBe(400);
      expect(await exec('x'.repeat(70 * 1024))).toBe(400);
      expect(sessions.exec).not.toHaveBeenCalled();
    });
  });

  it('parseExecBody takes only a command with a finite time limit', () => {
    expect(parseExecBody({ command: 'ls', timeoutSeconds: 5 })).toEqual({
      command: 'ls',
      timeoutSeconds: 5,
    });
    expect(parseExecBody({ command: 'ls', timeoutSeconds: NaN })).toBeNull();
    expect(parseExecBody(null)).toBeNull();
  });

  describe('terminals', () => {
    let api: Server;
    let apiPort: number;
    let statusFor: ReturnType<typeof vi.fn>;
    let findUser: ReturnType<typeof vi.fn>;
    const jwt = new JwtService({ secret: SECRET });

    beforeEach(async () => {
      api = createServer();
      statusFor = vi.fn().mockResolvedValue(SandboxSessionStatusEnum.READY);
      findUser = vi.fn().mockResolvedValue({ id: 3, roles: [Role.TEACHER] });
      new SandboxShellProxy(
        stub<HttpAdapterHost>({
          httpAdapter: { getHttpServer: () => api },
        }),
        stub<SandboxSessionsService>({ statusFor }),
        client,
        stub<EntityManager>({ fork: () => ({ findOne: findUser }) }),
        stub<ConfigService>({ getOrThrow: () => SECRET }),
      ).onApplicationBootstrap();
      await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
      apiPort = (api.address() as AddressInfo).port;
    });

    afterEach(() => {
      api.closeAllConnections();
      api.close();
    });

    const open = (
      over: { token?: string; origin?: string; path?: string } = {},
    ) =>
      new WebSocket(
        `ws://127.0.0.1:${apiPort}${over.path ?? '/api/sandbox-sessions/7/shell?cols=100&rows=30'}`,
        {
          headers: {
            origin: over.origin ?? ORIGIN,
            cookie: `access_token=${over.token ?? jwt.sign({ sub: 3, roles: [Role.TEACHER] })}`,
          },
        },
      );

    /** The HTTP status a refused terminal gets. */
    const refusal = (over: Parameters<typeof open>[0] = {}) =>
      new Promise<number | undefined>((resolve, reject) => {
        const socket = open(over);
        socket.on('unexpected-response', (_req, res) => {
          resolve(res.statusCode);
          res.destroy();
        });
        socket.on('open', () => reject(new Error('It was let in')));
        socket.on('error', () => undefined);
      });

    const nextMessage = (socket: WebSocket) =>
      new Promise<string>((resolve) =>
        socket.once('message', (data: Buffer) => resolve(data.toString())),
      );
    const closed = (socket: WebSocket) =>
      new Promise<number>((resolve) => socket.once('close', resolve));

    it('connect a browser to the shell and back', async () => {
      sessions.attachShell.mockImplementation((_id: number, ws: WebSocket) => {
        ws.on('message', (data: Buffer) => ws.send(`echo ${data.toString()}`));
        return Promise.resolve();
      });
      const browser = open();
      // Sent before the proxy has reached the sandbox: kept until it has
      browser.on('open', () => browser.send('first'));
      expect(await nextMessage(browser)).toBe('echo first');
      browser.send('second');
      expect(await nextMessage(browser)).toBe('echo second');
      expect(sessions.attachShell).toHaveBeenCalledWith(
        7,
        expect.anything(),
        100,
        30,
        ShellContainerEnum.GRADER,
      );
      browser.close();
      await closed(browser);
    });

    it('reach the container they ask for', async () => {
      sessions.attachShell.mockResolvedValue(undefined);
      const browser = open({
        path: '/api/sandbox-sessions/7/shell?cols=100&rows=30&container=STUDENT',
      });
      await vi.waitFor(() =>
        expect(sessions.attachShell).toHaveBeenCalledWith(
          7,
          expect.anything(),
          100,
          30,
          ShellContainerEnum.STUDENT,
        ),
      );
      browser.close();
      await closed(browser);
    });

    it('show why a shell could not open', async () => {
      sessions.attachShell.mockRejectedValue(
        new SessionStateError('At most 3 terminals per session'),
      );
      const browser = open();
      const ended = closed(browser);
      expect(JSON.parse(await nextMessage(browser))).toEqual({
        type: 'error',
        message: 'At most 3 terminals per session',
      });
      expect(await ended).toBe(1011);

      sessions.attachShell.mockRejectedValue(new Error('secret path'));
      expect(await nextMessage(open())).toContain("couldn't be opened");
    });

    it('say so when the sandbox cannot be reached', async () => {
      vi.stubEnv('SANDBOX_PORT', String(await freePort()));
      expect(await nextMessage(open())).toContain("couldn't be reached");
    });

    it("refuse other sites, strangers, students, and sessions that aren't ready", async () => {
      expect(await refusal({ origin: 'https://evil.example' })).toBe(403);
      expect(await refusal({ token: '' })).toBe(401);
      expect(await refusal({ token: 'forged' })).toBe(401);
      // What the account is now counts, not what the token says
      findUser.mockResolvedValueOnce({ id: 3, roles: [Role.STUDENT] });
      expect(await refusal()).toBe(401);
      findUser.mockResolvedValueOnce(null);
      expect(await refusal()).toBe(401);
      statusFor.mockResolvedValue(null);
      expect(await refusal()).toBe(404);
      statusFor.mockResolvedValue(SandboxSessionStatusEnum.STARTING);
      expect(await refusal()).toBe(409);
      statusFor.mockRejectedValue(new Error('db down'));
      expect(await refusal()).toBe(500);
      expect(sessions.attachShell).not.toHaveBeenCalled();
    });

    it('need a ticket on the sandbox side too', async () => {
      const direct = (path: string) =>
        new Promise<number | undefined>((resolve) => {
          const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
          socket.on('unexpected-response', (_req, res) => {
            resolve(res.statusCode);
            res.destroy();
          });
          socket.on('error', () => undefined);
        });
      expect(await direct('/sessions/7/shell?ticket=bad')).toBe(401);
      expect(await direct('/sessions/7/reset')).toBe(404);
    });
  });
});
