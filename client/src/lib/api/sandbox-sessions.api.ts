import { apiUrl, client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

type SandboxSessionDto = components['schemas']['SandboxSessionDto'];
type ActiveSandboxSessionDto = components['schemas']['ActiveSandboxSessionDto'];
type SandboxSessionStatus = components['schemas']['SandboxSessionStatusEnum'];
type SandboxSessionEndReason = components['schemas']['SandboxSessionEndReasonEnum'];
type SandboxStageValue = components['schemas']['SandboxStageEnum'];
type SandboxImageLogsDto = components['schemas']['SandboxImageLogsDto'];
type SandboxImageLogDto = components['schemas']['SandboxImageLogDto'];

export type {
  SandboxSessionDto,
  ActiveSandboxSessionDto,
  SandboxSessionStatus,
  SandboxSessionEndReason,
  SandboxImageLogsDto,
  SandboxImageLogDto,
};

/** My latest shell session on a lab (ended ones too, to show why), and whether shells are on. */
export async function getActiveSession(labId: number): Promise<ApiResponse<ActiveSandboxSessionDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/session', { params: { path: { id: labId } } });
  if (error || !data) return apiFailure(error, 'Could not load shell session');
  return { success: true, data, error: null };
}

export async function startSession(
  labId: number,
  sampleId: number,
  stage: SandboxStageValue,
  isolated: boolean
): Promise<ApiResponse<SandboxSessionDto>> {
  const { data, error } = await client.POST('/api/labs/{id}/session', {
    params: { path: { id: labId } },
    body: { sampleId, stage, isolated },
  });
  if (error || !data) return apiFailure(error, 'Could not start shell session');
  return { success: true, data, error: null };
}

export async function getSession(sessionId: number): Promise<ApiResponse<SandboxSessionDto>> {
  const { data, error } = await client.GET('/api/sandbox-sessions/{sessionId}', {
    params: { path: { sessionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load shell session');
  return { success: true, data, error: null };
}

/** Move the shell to a step; RUN runs the grader. The session says CHANGING until it's there. */
export async function changeSessionStage(
  sessionId: number,
  stage: SandboxStageValue
): Promise<ApiResponse<SandboxSessionDto>> {
  const { data, error } = await client.POST('/api/sandbox-sessions/{sessionId}/stage', {
    params: { path: { sessionId } },
    body: { stage },
  });
  if (error || !data) return apiFailure(error, stage === 'RUN' ? 'Could not run grader' : 'Could not change step');
  return { success: true, data, error: null };
}

export async function getSessionImageLogs(sessionId: number): Promise<ApiResponse<SandboxImageLogsDto>> {
  const { data, error } = await client.GET('/api/sandbox-sessions/{sessionId}/image-logs', {
    params: { path: { sessionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load image logs');
  return { success: true, data, error: null };
}

export async function resetSession(sessionId: number): Promise<ApiResponse<SandboxSessionDto>> {
  const { data, error } = await client.POST('/api/sandbox-sessions/{sessionId}/reset', {
    params: { path: { sessionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not reset workspace');
  return { success: true, data, error: null };
}

export async function endSession(sessionId: number): Promise<ApiResponse<SandboxSessionDto>> {
  const { data, error } = await client.DELETE('/api/sandbox-sessions/{sessionId}', {
    params: { path: { sessionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not end shell session');
  return { success: true, data, error: null };
}

/** Which of an isolated session's two containers a terminal is in. */
export type ShellContainer = 'GRADER' | 'STUDENT';

export type ShellConnectionState = 'connecting' | 'open' | 'closed';

/**
 * One terminal's connection to a session's container. Output that arrives before the
 * terminal listens is kept and handed over when it does.
 */
export interface ShellConnection {
  /** Receive terminal output. Returns a function that stops listening. */
  listen(onOutput: (bytes: Uint8Array) => void): () => void;
  send(input: string): void;
  resize(cols: number, rows: number): void;
  close(): void;
}

/**
 * Open a terminal in one of the session's containers. The API checks the sign-in cookie, so call
 * any API endpoint first when the access token may have expired (getSession does).
 */
export function openShell(
  sessionId: number,
  container: ShellContainer,
  onState: (state: ShellConnectionState, message: string | null) => void
): ShellConnection {
  const url = new URL(apiUrl(`/api/sandbox-sessions/${sessionId}/shell`), window.location.href);
  url.searchParams.set('container', container);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  const encoder = new TextEncoder();

  let listener: ((bytes: Uint8Array) => void) | null = null;
  let early: Uint8Array[] = [];
  const queued: (string | Uint8Array)[] = [];
  let message: string | null = null;

  const write = (data: string | Uint8Array) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(data);
    else if (socket.readyState === WebSocket.CONNECTING) queued.push(data);
  };

  socket.addEventListener('open', () => {
    onState('open', null);
    for (const data of queued.splice(0)) socket.send(data);
  });
  socket.addEventListener('message', (event: MessageEvent<ArrayBuffer | string>) => {
    if (typeof event.data === 'string') {
      // Control messages from the server
      try {
        const control: unknown = JSON.parse(event.data);
        if (
          typeof control === 'object' &&
          control !== null &&
          'type' in control &&
          control.type === 'error' &&
          'message' in control &&
          typeof control.message === 'string'
        ) {
          message = control.message;
        }
      } catch {
        // Not a control message; ignore
      }
      return;
    }
    const bytes = new Uint8Array(event.data);
    if (listener) listener(bytes);
    else early.push(bytes);
  });
  socket.addEventListener('close', (event) => {
    onState('closed', message ?? (event.code === 1000 ? null : 'The terminal was disconnected.'));
  });

  return {
    listen(onOutput) {
      listener = onOutput;
      for (const bytes of early) onOutput(bytes);
      early = [];
      return () => {
        if (listener === onOutput) listener = null;
      };
    },
    send(input) {
      write(encoder.encode(input));
    },
    resize(cols, rows) {
      write(JSON.stringify({ type: 'resize', cols, rows }));
    },
    close() {
      socket.close(1000);
    },
  };
}
