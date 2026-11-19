import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import * as http from 'http';
import { WebSocketServer } from 'ws';
import {
  sandboxAddress,
  TICKET_HEADER,
  verifyTicket,
} from '../labs/sandboxTicket';
import {
  SandboxSessionEndReasonEnum,
  SandboxStageEnum,
} from '../labs/enums/sandboxSession.enum';
import { stackOf } from '../logging/stackOf';
import { SessionManager, SessionStateError } from './session-manager.service';

function isStage(value: string | undefined): value is SandboxStageEnum {
  return Object.values<string>(SandboxStageEnum).includes(value ?? '');
}

const ROUTE =
  /^\/sessions\/(\d+)\/(start|reset|end|shell|stage\/(SETUP|BUILD|WORKSPACE|RUN))$/;

/**
 * The sandbox process's internal server, for the API only: session actions over HTTP and
 * terminals over WebSockets. Every call carries a ticket the API signed for that session,
 * so nothing else on the network can drive a container. Bound to localhost by default.
 */
@Injectable()
export class SandboxServer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SandboxServer.name);
  private server?: http.Server;
  private readonly sockets = new WebSocketServer({ noServer: true });

  constructor(private readonly sessions: SessionManager) {}

  onApplicationBootstrap() {
    const { host, port } = sandboxAddress();
    this.server = http.createServer((req, res) => void this.handle(req, res));
    this.server.on('upgrade', (req, socket, head) => {
      const route = this.route(req);
      if (!route || route.action !== 'shell') {
        socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
        return;
      }
      const url = new URL(req.url ?? '', 'http://sandbox');
      if (!verifyTicket(url.searchParams.get('ticket'), route.sessionId)) {
        socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
        return;
      }
      const cols = Number(url.searchParams.get('cols')) || 80;
      const rows = Number(url.searchParams.get('rows')) || 24;
      this.sockets.handleUpgrade(req, socket, head, (ws) => {
        this.sessions
          .attachShell(route.sessionId, ws, cols, rows)
          .catch((err: unknown) => {
            const message =
              err instanceof SessionStateError
                ? err.message
                : "The terminal couldn't be opened";
            if (!(err instanceof SessionStateError)) {
              this.logger.error('Failed to open a shell', stackOf(err));
            }
            ws.send(JSON.stringify({ type: 'error', message }));
            ws.close(1011, message.slice(0, 120));
          });
      });
    });
    this.server.listen(port, host, () =>
      this.logger.log(`Listening on ${host}:${port}`),
    );
  }

  onModuleDestroy() {
    this.sockets.close();
    this.server?.close();
  }

  private route(req: http.IncomingMessage) {
    const { pathname } = new URL(req.url ?? '', 'http://sandbox');
    const match = ROUTE.exec(pathname);
    if (!match) return null;
    const stage = isStage(match[3]) ? match[3] : null;
    return {
      sessionId: Number(match[1]),
      action: stage ? 'stage' : match[2],
      stage,
    };
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const reply = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const route = this.route(req);
    if (!route || route.action === 'shell' || req.method !== 'POST') {
      return reply(404, { message: 'Not found' });
    }
    const ticket = req.headers[TICKET_HEADER];
    if (
      !verifyTicket(typeof ticket === 'string' ? ticket : null, route.sessionId)
    ) {
      return reply(401, { message: 'Bad ticket' });
    }
    try {
      switch (route.action) {
        case 'start':
          this.sessions.start(route.sessionId);
          return reply(202, {});
        case 'stage':
          if (!route.stage) break;
          await this.sessions.changeStage(route.sessionId, route.stage);
          return reply(202, {});
        case 'reset':
          await this.sessions.reset(route.sessionId);
          return reply(202, {});
        case 'end':
          await this.sessions.end(
            route.sessionId,
            SandboxSessionEndReasonEnum.USER,
          );
          return reply(200, {});
      }
      return reply(404, { message: 'Not found' });
    } catch (err) {
      if (err instanceof SessionStateError) {
        return reply(409, { message: err.message });
      }
      this.logger.error(`Session ${route.action} failed`, stackOf(err));
      return reply(500, { message: 'The sandbox failed' });
    }
  }
}
