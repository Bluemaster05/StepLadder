import { Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { StringDecoder } from 'string_decoder';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';

/**
 * Live grader output for playground runs. The process running the grader appends its
 * stdout and stderr to a Redis stream per run as they arrive; the API reads the stream
 * and sends it to the run page. The run's saved output stays the record: the stream is
 * only for watching, and expires soon after the run ends.
 */

const logger = new Logger('LiveOutput');

/** Output is sent in batches this often. */
export const LIVE_FLUSH_MS = 150;
/** Each of stdout and stderr is streamed up to this much, like the saved output. */
export const LIVE_MAX_BYTES = 256 * 1024;
/** How long a finished run's stream is kept, for pages opened just after it ended. */
const KEEP_SECONDS = 600;
/** And an unfinished one's, in case its process died mid-run. */
const ABANDONED_SECONDS = 6 * 60 * 60;

export type LiveStream = 'stdout' | 'stderr';

/** One entry in a run's stream. */
export type LiveEntry =
  | { type: 'output'; stream: LiveStream; text: string }
  | { type: 'truncated'; stream: LiveStream }
  | { type: 'done' };

export function liveOutputKey(runId: number): string {
  return `${getQueuePrefix()}:lab-run-output:${runId}`;
}

/** The Redis commands the publisher uses. */
export interface LiveOutputRedis {
  xadd(key: string, id: string, ...fields: string[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

let shared: Redis | null = null;
function publisherConnection(): Redis {
  shared ??= new Redis(getRedisConnection());
  return shared;
}

/** Close the shared publishing connection (process shutdown, tests). */
export async function closeLiveOutput(): Promise<void> {
  const connection = shared;
  shared = null;
  await connection?.quit().catch(() => undefined);
}

/** Parse one stream entry's fields ([name, value, name, value, ...]). */
export function parseLiveEntry(fields: string[]): LiveEntry | null {
  const map = new Map<string, string>();
  for (let i = 0; i + 1 < fields.length; i += 2)
    map.set(fields[i], fields[i + 1]);
  const type = map.get('type');
  const stream = map.get('stream');
  if (type === 'done') return { type: 'done' };
  if (stream !== 'stdout' && stream !== 'stderr') return null;
  if (type === 'truncated') return { type: 'truncated', stream };
  if (type === 'output') return { type, stream, text: map.get('text') ?? '' };
  return null;
}

/**
 * Collects a run's output and appends it to its stream in batches. push never throws and
 * never waits: a Redis problem only costs the live view, never the run.
 */
export class LiveOutputPublisher {
  private readonly key: string;
  private readonly decoders = {
    stdout: new StringDecoder('utf8'),
    stderr: new StringDecoder('utf8'),
  };
  private readonly pending = { stdout: '', stderr: '' };
  private readonly sent = { stdout: 0, stderr: 0 };
  private readonly cut = { stdout: false, stderr: false };
  private readonly truncatedPending: LiveStream[] = [];
  private timer: NodeJS.Timeout | null = null;
  private expirySet = false;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    runId: number,
    private readonly redis: LiveOutputRedis = publisherConnection(),
  ) {
    this.key = liveOutputKey(runId);
  }

  push = (stream: LiveStream, chunk: Buffer): void => {
    if (this.cut[stream]) return;
    const room = LIVE_MAX_BYTES - this.sent[stream];
    const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
    this.sent[stream] += part.length;
    this.pending[stream] += this.decoders[stream].write(part);
    if (chunk.length > room) {
      this.cut[stream] = true;
      this.truncatedPending.push(stream);
    }
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.flush();
    }, LIVE_FLUSH_MS);
  };

  /** Send what's left and mark the stream done. */
  async finish(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const stream of ['stdout', 'stderr'] as const) {
      this.pending[stream] += this.decoders[stream].end();
    }
    this.flush();
    this.enqueue(async () => {
      await this.redis.xadd(this.key, '*', 'type', 'done');
      await this.redis.expire(this.key, KEEP_SECONDS);
    });
    await this.writing;
  }

  private flush() {
    for (const stream of ['stdout', 'stderr'] as const) {
      const text = this.pending[stream];
      this.pending[stream] = '';
      if (text) {
        this.enqueue(async () => {
          await this.redis.xadd(
            this.key,
            '*',
            'type',
            'output',
            'stream',
            stream,
            'text',
            text,
          );
          if (!this.expirySet) {
            // In case the run never finishes (its process dies) to mark it done
            this.expirySet = true;
            await this.redis.expire(this.key, ABANDONED_SECONDS);
          }
        });
      }
    }
    for (const stream of this.truncatedPending.splice(0)) {
      this.enqueue(async () => {
        await this.redis.xadd(
          this.key,
          '*',
          'type',
          'truncated',
          'stream',
          stream,
        );
      });
    }
  }

  /** Writes go out one at a time, in order. */
  private enqueue(write: () => Promise<void>) {
    this.writing = this.writing.then(write).catch((err: unknown) => {
      logger.warn(`Live output for ${this.key} failed: ${stackOf(err)}`);
    });
  }
}
