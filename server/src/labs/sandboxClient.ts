import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sandboxAddress, signTicket, TICKET_HEADER } from './sandboxTicket';
import type {
  SandboxStageEnum,
  ShellContainerEnum,
} from './enums/sandboxSession.enum';

export type SandboxAction =
  'start' | 'reset' | 'end' | `stage/${SandboxStageEnum}`;

const UNREACHABLE =
  "The playground sandbox isn't running. Ask an admin to start it.";
// It's running, but didn't answer in time
const BUSY =
  "The playground sandbox is busy and didn't respond in time. Wait a minute and try again.";

/** The API's side of the sandbox's internal server: session actions, signed per call. */
@Injectable()
export class SandboxClient {
  /** The sandbox's reply body; a 409 becomes a ConflictException with its message. */
  async call(
    action: SandboxAction,
    sessionId: number,
    userId: number,
  ): Promise<unknown> {
    return this.post(action, sessionId, userId, undefined, 60_000);
  }

  /** Run one command in the session's container (see SessionManager.exec). */
  async exec(
    sessionId: number,
    userId: number,
    command: string,
    timeoutSeconds: number,
  ): Promise<unknown> {
    return this.post(
      'exec',
      sessionId,
      userId,
      { command, timeoutSeconds },
      // Past the command's own limit, the sandbox's backstop and the reply
      (timeoutSeconds + 30) * 1000,
    );
  }

  private async post(
    action: SandboxAction | 'exec',
    sessionId: number,
    userId: number,
    body: object | undefined,
    timeoutMs: number,
  ): Promise<unknown> {
    const { host, port } = sandboxAddress();
    let res: Response;
    try {
      res = await fetch(
        `http://${host}:${port}/sessions/${sessionId}/${action}`,
        {
          method: 'POST',
          headers: {
            [TICKET_HEADER]: signTicket(sessionId, userId),
            ...(body && { 'content-type': 'application/json' }),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch (err) {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      throw new ServiceUnavailableException(timedOut ? BUSY : UNREACHABLE);
    }
    const reply: unknown = await res.json().catch(() => ({}));
    if (res.ok) return reply;
    const message =
      typeof reply === 'object' &&
      reply !== null &&
      'message' in reply &&
      typeof reply.message === 'string'
        ? reply.message
        : 'The sandbox failed';
    if (res.status === 409) throw new ConflictException(message);
    throw new ServiceUnavailableException(message);
  }

  /** Where the API's shell proxy connects a terminal. */
  shellUrl(
    sessionId: number,
    userId: number,
    cols: number,
    rows: number,
    container: ShellContainerEnum,
  ) {
    const { host, port } = sandboxAddress();
    const params = new URLSearchParams({
      ticket: signTicket(sessionId, userId),
      cols: String(cols),
      rows: String(rows),
      container,
    });
    return `ws://${host}:${port}/sessions/${sessionId}/shell?${params}`;
  }
}
