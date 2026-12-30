import { WebSocket, type RawData } from 'ws';

/** Stop reading a shell's output once this much is waiting for a slow receiver. */
const MAX_WAITING_BYTES = 1024 * 1024;
const CHECK_MS = 50;

/** Something that can hold its output back: a stream, or another WebSocket. */
interface Pausable {
  pause(): unknown;
  resume(): unknown;
}

/**
 * Sends a shell's output to a WebSocket, pausing the shell while the other end is behind.
 * Without that, something like `yes` on a slow connection would pile up in memory.
 */
export class ShellRelay {
  private check: NodeJS.Timeout | undefined;

  constructor(
    private readonly socket: WebSocket,
    private readonly source: Pausable,
  ) {}

  send(data: RawData, isBinary: boolean): void {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(data, { binary: isBinary });
    if (this.check || this.socket.bufferedAmount <= MAX_WAITING_BYTES) return;
    this.source.pause();
    this.check = setInterval(() => {
      const behind =
        this.socket.readyState === WebSocket.OPEN &&
        this.socket.bufferedAmount > MAX_WAITING_BYTES / 2;
      if (!behind) this.stop();
    }, CHECK_MS);
  }

  /** Lets the shell go on, e.g. so it can finish once the socket has closed. */
  stop(): void {
    if (!this.check) return;
    clearInterval(this.check);
    this.check = undefined;
    this.source.resume();
  }
}
