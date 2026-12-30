import { EventEmitter } from 'events';

const h = vi.hoisted(() => ({
  redis: undefined as unknown as EventEmitter & {
    status: string;
    publish: ReturnType<typeof vi.fn>;
    quit: ReturnType<typeof vi.fn>;
  },
}));
vi.mock('ioredis', () => ({
  default: class FakeRedis {
    constructor() {
      return h.redis;
    }
  },
}));

import {
  closeConcurrencyPublisher,
  publishConcurrencyUpdate,
} from './concurrencySync';

describe('publishConcurrencyUpdate', () => {
  beforeEach(() => {
    h.redis = Object.assign(new EventEmitter(), {
      status: 'connecting',
      publish: vi.fn().mockResolvedValue(1),
      quit: vi.fn().mockResolvedValue('OK'),
    });
  });
  afterEach(() => closeConcurrencyPublisher());

  it('waits for the connection, so the first change after a start is sent', async () => {
    const sent = publishConcurrencyUpdate({
      gradingConcurrency: 6,
      sandboxConcurrency: 3,
    });
    expect(h.redis.publish).not.toHaveBeenCalled();
    h.redis.status = 'ready';
    h.redis.emit('ready');
    await sent;
    expect(h.redis.publish).toHaveBeenCalledWith(
      expect.stringContaining('runner-concurrency'),
      JSON.stringify({ gradingConcurrency: 6, sandboxConcurrency: 3 }),
    );
  });

  it('never fails the save when Redis is down', async () => {
    const sent = publishConcurrencyUpdate({
      gradingConcurrency: 6,
      sandboxConcurrency: 3,
    });
    h.redis.emit('error', new Error('connect ECONNREFUSED'));
    await expect(sent).resolves.toBeUndefined();
    expect(h.redis.publish).not.toHaveBeenCalled();
  });
});
