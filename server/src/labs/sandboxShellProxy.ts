import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { IncomingMessage } from 'http';
import { Server } from 'net';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { User } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';
import { SandboxSessionsService } from './sandbox-sessions.service';
import {
  SandboxSessionStatusEnum,
  shellContainerOf,
} from './enums/sandboxSession.enum';
import { SandboxClient } from './sandboxClient';
import { ShellRelay } from './relay';
import { stackOf } from '../logging/stackOf';

/** Largest message a browser may send: typing and pasting, not files. */
const MAX_MESSAGE_BYTES = 1024 * 1024;

const SHELL_PATH = /^\/api\/sandbox-sessions\/(\d+)\/shell$/;

/** Answers an upgrade with an error instead, and hangs up. */
function refuse(socket: Duplex, status: string) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

/** The value of one cookie in a Cookie header. */
export function cookieValue(
  header: string | undefined,
  name: string,
): string | null {
  for (const part of (header ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Whether a browser on this origin may open terminals (the same list CORS allows). */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((allowed) => allowed.trim())
    .includes(origin);
}

/**
 * Terminals for playground sessions: a WebSocket at /api/sandbox-sessions/:id/shell, checked
 * here (allowed origin, signed-in teacher, their own ready session) and piped to the
 * sandbox process. Browsers send cookies with WebSockets but no CORS check applies, so the
 * Origin check is what stops other sites from opening a shell as the teacher.
 */
@Injectable()
export class SandboxShellProxy implements OnApplicationBootstrap {
  private readonly logger = new Logger(SandboxShellProxy.name);
  private readonly sockets = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
  });
  private readonly jwt: JwtService;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly sessions: SandboxSessionsService,
    private readonly sandbox: SandboxClient,
    private readonly em: EntityManager,
    config: ConfigService,
  ) {
    this.jwt = new JwtService({ secret: config.getOrThrow('JWT_SECRET') });
  }

  onApplicationBootstrap() {
    const server: unknown = this.adapterHost.httpAdapter?.getHttpServer();
    // http and https servers are both net servers; there's none in some tests
    if (!(server instanceof Server)) return;
    server.on(
      'upgrade',
      (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        // Node drops its own socket error listener before 'upgrade', so a client that hangs
        // up before handleUpgrade adds one would otherwise crash the process
        const onSocketError = () => socket.destroy();
        socket.on('error', onSocketError);
        // Not every request target is a URL ("//" isn't)
        const url = URL.parse(req.url ?? '', 'http://api');
        const match = SHELL_PATH.exec(url?.pathname ?? '');
        if (!url || !match) {
          refuse(socket, '404 Not Found');
          return;
        }
        this.upgrade(
          req,
          socket,
          head,
          Number(match[1]),
          url.searchParams,
          onSocketError,
        ).catch((err: unknown) => {
          this.logger.error('Failed to open a shell', stackOf(err));
          socket.destroy();
        });
      },
    );
  }

  private async upgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    sessionId: number,
    params: URLSearchParams,
    onSocketError: () => void,
  ) {
    if (!isAllowedOrigin(req.headers.origin))
      return refuse(socket, '403 Forbidden');

    const userId = await this.teacherId(req);
    if (userId === null) return refuse(socket, '401 Unauthorized');
    let status: SandboxSessionStatusEnum | null;
    try {
      status = await this.sessions.statusFor(sessionId, userId);
    } catch (err) {
      this.logger.error('Failed to look up a shell session', stackOf(err));
      return refuse(socket, '500 Internal Server Error');
    }
    if (status === null) return refuse(socket, '404 Not Found');
    if (status !== SandboxSessionStatusEnum.READY)
      return refuse(socket, '409 Conflict');

    const cols = Number(params.get('cols')) || 80;
    const rows = Number(params.get('rows')) || 24;
    const container = shellContainerOf(params.get('container'));
    if (socket.destroyed) return;
    // handleUpgrade adds its own error listener
    socket.off('error', onSocketError);
    this.sockets.handleUpgrade(req, socket, head, (browser) =>
      this.pipe(
        browser,
        this.sandbox.shellUrl(sessionId, userId, cols, rows, container),
      ),
    );
  }

  /** Pass frames both ways until either side closes. */
  private pipe(browser: WebSocket, sandboxUrl: string) {
    const upstream = new WebSocket(sandboxUrl);
    const pending: { data: Buffer; isBinary: boolean }[] = [];

    browser.on('message', (data, isBinary) => {
      const buffer = Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.from(
            data instanceof ArrayBuffer ? new Uint8Array(data) : data,
          );
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send(buffer, { binary: isBinary });
      } else if (pending.length < 100) {
        pending.push({ data: buffer, isBinary });
      }
    });
    upstream.on('open', () => {
      for (const { data, isBinary } of pending.splice(0)) {
        upstream.send(data, { binary: isBinary });
      }
    });
    const relay = new ShellRelay(browser, upstream);
    upstream.on('message', (data, isBinary) => relay.send(data, isBinary));

    const closeBoth = (code: number, reason: string) => {
      relay.stop();
      // Codes the browser may not be sent as-is become a normal close
      const safe = code >= 3000 || code === 1000 || code === 1011 ? code : 1000;
      if (browser.readyState === WebSocket.OPEN) browser.close(safe, reason);
      if (
        upstream.readyState === WebSocket.OPEN ||
        upstream.readyState === WebSocket.CONNECTING
      ) {
        upstream.terminate();
      }
    };
    upstream.on('close', (code, reason) => closeBoth(code, reason.toString()));
    upstream.on('error', (err) => {
      this.logger.warn(`Sandbox shell connection failed: ${stackOf(err)}`);
      if (browser.readyState === WebSocket.OPEN) {
        browser.send(
          JSON.stringify({
            type: 'error',
            message: "The playground sandbox couldn't be reached",
          }),
        );
      }
      closeBoth(1011, 'Sandbox unreachable');
    });
    browser.on('close', () => closeBoth(1000, ''));
    browser.on('error', () => closeBoth(1000, ''));
  }

  /**
   * The signed-in user's id when they're a teacher. The access_token cookie says who they
   * are, and the database whether they still are one.
   */
  private async teacherId(req: IncomingMessage): Promise<number | null> {
    const token = cookieValue(req.headers.cookie, 'access_token');
    if (!token) return null;
    let userId: number;
    try {
      const payload: unknown = await this.jwt.verifyAsync(token);
      if (typeof payload !== 'object' || payload === null) return null;
      if (!('sub' in payload) || typeof payload.sub !== 'number') return null;
      userId = payload.sub;
    } catch {
      return null;
    }
    const user = await this.em
      .fork()
      .findOne(User, { id: userId }, { fields: ['id', 'roles'] });
    return user && hasRole(user, Role.TEACHER) ? userId : null;
  }
}
