import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sandboxAddress, signTicket, TICKET_HEADER } from './sandboxTicket';
import type { SandboxStageEnum } from './enums/sandboxSession.enum';

export type SandboxAction =
  'start' | 'reset' | 'end' | `stage/${SandboxStageEnum}`;

const UNREACHABLE =
  "The playground sandbox isn't running. Ask an admin to start it.";

/** The API's side of the sandbox's internal server: session actions, signed per call. */
@Injectable()
export class SandboxClient {
  /** The sandbox's reply body; a 409 becomes a ConflictException with its message. */
  async call(
    action: SandboxAction,
    sessionId: number,
    userId: number,
  ): Promise<unknown> {
    const { host, port } = sandboxAddress();
    let res: Response;
    try {
      res = await fetch(
        `http://${host}:${port}/sessions/${sessionId}/${action}`,
        {
          method: 'POST',
          headers: { [TICKET_HEADER]: signTicket(sessionId, userId) },
          signal: AbortSignal.timeout(60_000),
        },
      );
    } catch {
      throw new ServiceUnavailableException(UNREACHABLE);
    }
    const body: unknown = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const message =
      typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : 'The sandbox failed';
    if (res.status === 409) throw new ConflictException(message);
    throw new ServiceUnavailableException(message);
  }

  /** Where the API's shell proxy connects a terminal. */
  shellUrl(sessionId: number, userId: number, cols: number, rows: number) {
    const { host, port } = sandboxAddress();
    const params = new URLSearchParams({
      ticket: signTicket(sessionId, userId),
      cols: String(cols),
      rows: String(rows),
    });
    return `ws://${host}:${port}/sessions/${sessionId}/shell?${params}`;
  }
}
