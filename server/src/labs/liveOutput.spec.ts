import {
  LIVE_FLUSH_MS,
  LIVE_MAX_BYTES,
  LiveOutputPublisher,
  parseLiveEntry,
  type LiveEntry,
} from './liveOutput';

/** Records what the publisher writes, as parsed entries. */
function fakeRedis() {
  const entries: LiveEntry[] = [];
  const expires: number[] = [];
  return {
    entries,
    expires,
    redis: {
      xadd: (_key: string, _id: string, ...fields: string[]) => {
        const entry = parseLiveEntry(fields);
        if (entry) entries.push(entry);
        return Promise.resolve('1-0');
      },
      expire: (_key: string, seconds: number) => {
        expires.push(seconds);
        return Promise.resolve(1);
      },
    },
  };
}

describe('LiveOutputPublisher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends output in batches, then done', async () => {
    const fake = fakeRedis();
    const publisher = new LiveOutputPublisher(1, fake.redis);
    publisher.push('stdout', Buffer.from('Running test 1\n'));
    publisher.push('stdout', Buffer.from('Running test 2\n'));
    publisher.push('stderr', Buffer.from('warning\n'));
    expect(fake.entries).toEqual([]);

    await vi.advanceTimersByTimeAsync(LIVE_FLUSH_MS);
    expect(fake.entries).toEqual([
      {
        type: 'output',
        stream: 'stdout',
        text: 'Running test 1\nRunning test 2\n',
      },
      { type: 'output', stream: 'stderr', text: 'warning\n' },
    ]);

    publisher.push('stdout', Buffer.from('done\n'));
    await publisher.finish();
    expect(fake.entries.slice(2)).toEqual([
      { type: 'output', stream: 'stdout', text: 'done\n' },
      { type: 'done' },
    ]);
  });

  it('keeps a character split across chunks whole', async () => {
    const fake = fakeRedis();
    const publisher = new LiveOutputPublisher(1, fake.redis);
    const check = Buffer.from('✓ passed\n');
    publisher.push('stdout', check.subarray(0, 2));
    await vi.advanceTimersByTimeAsync(LIVE_FLUSH_MS);
    publisher.push('stdout', check.subarray(2));
    await publisher.finish();
    const text = fake.entries
      .map((e) => (e.type === 'output' ? e.text : ''))
      .join('');
    expect(text).toBe('✓ passed\n');
  });

  it('stops at the cap and says so', async () => {
    const fake = fakeRedis();
    const publisher = new LiveOutputPublisher(1, fake.redis);
    publisher.push('stdout', Buffer.alloc(LIVE_MAX_BYTES + 10, 'a'));
    publisher.push('stdout', Buffer.from('more'));
    await publisher.finish();
    const output = fake.entries.filter((e) => e.type === 'output');
    expect(output.map((e) => e.text.length)).toEqual([LIVE_MAX_BYTES]);
    expect(fake.entries.slice(-2)).toEqual([
      { type: 'truncated', stream: 'stdout' },
      { type: 'done' },
    ]);
  });

  it('never throws when Redis fails', async () => {
    const publisher = new LiveOutputPublisher(1, {
      xadd: () => Promise.reject(new Error('down')),
      expire: () => Promise.reject(new Error('down')),
    });
    publisher.push('stdout', Buffer.from('hi'));
    await expect(publisher.finish()).resolves.toBeUndefined();
  });
});

describe('parseLiveEntry', () => {
  it('ignores entries it does not know', () => {
    expect(parseLiveEntry(['type', 'output', 'stream', 'other'])).toBeNull();
    expect(parseLiveEntry(['type', 'nope'])).toBeNull();
  });
});
