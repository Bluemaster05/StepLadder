import Redis from 'ioredis';
import type { Response } from 'express';
import { getRedisConnection } from '../submissions/redisConnection';
import { liveOutputKey, parseLiveEntry, type LiveEntry } from './liveOutput';

/** A blocked read gives up this often, to send a keep-alive and check the run. */
const BLOCK_MS = 10_000;

/**
 * Send a run's live output as server-sent events: what's in its stream so far, then new
 * entries as they're added, until the run is done or the page goes away. Each event's data
 * is a LiveEntry as JSON; the last is {"type":"done"}.
 *
 * stillRunning is checked when the stream is quiet, so a run that ended without marking
 * its stream done (its process died, or the stream expired) doesn't keep the page waiting.
 */
export async function streamLiveOutput(
  res: Response,
  runId: number,
  stillRunning: () => Promise<boolean>,
): Promise<void> {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Proxies that buffer responses would hold the output back
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const send = (entry: LiveEntry) =>
    res.write(`data: ${JSON.stringify(entry)}\n\n`);

  // Its own connection: a blocked read holds it
  const redis = new Redis({ ...getRedisConnection(), lazyConnect: true });
  let closed = false;
  res.on('close', () => {
    closed = true;
    redis.disconnect();
  });

  const key = liveOutputKey(runId);
  let lastId = '0';
  try {
    await redis.connect();
    if (!(await stillRunning()) && (await redis.exists(key)) === 0) {
      send({ type: 'done' });
      return;
    }
    while (!closed) {
      const reply = await redis.xread(
        'BLOCK',
        BLOCK_MS,
        'STREAMS',
        key,
        lastId,
      );
      if (closed) break;
      if (!reply) {
        res.write(': keep-alive\n\n');
        if (!(await stillRunning())) {
          send({ type: 'done' });
          return;
        }
        continue;
      }
      for (const [, entries] of reply) {
        for (const [id, fields] of entries) {
          lastId = id;
          const entry = parseLiveEntry(fields);
          if (!entry) continue;
          send(entry);
          if (entry.type === 'done') return;
        }
      }
    }
  } catch {
    // The page left (which disconnects Redis) or Redis failed: the saved output still shows
    if (!closed) send({ type: 'done' });
  } finally {
    redis.disconnect();
    if (!closed) res.end();
  }
}
