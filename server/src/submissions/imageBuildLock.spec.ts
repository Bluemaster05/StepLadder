import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type BuildLockRedis,
  type BuildLockStore,
  type BuildLockTiming,
  buildLockKey,
  ImageBuildCoordinator,
  redisBuildLockStore,
} from './imageBuildLock';
import { memoryBuildLockStore } from '../test-utils/memoryBuildLock';

const TIMING: BuildLockTiming = {
  ttlMs: 300,
  renewMs: 100,
  pollMs: 10,
  commandTimeoutMs: 50,
};

/** A promise and the function that settles it. */
function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('ImageBuildCoordinator', () => {
  let store: BuildLockStore;
  /** Two processes: each has its own in-memory list of builds, and they share the lock. */
  let sandbox: ImageBuildCoordinator;
  let worker: ImageBuildCoordinator;

  beforeEach(() => {
    store = memoryBuildLockStore();
    sandbox = new ImageBuildCoordinator(() => store, TIMING);
    worker = new ImageBuildCoordinator(() => store, TIMING);
  });

  it('runs one docker build when two processes ask for the same tag', async () => {
    let built = false;
    const finish = deferred();
    const build = vi.fn(async () => {
      await finish.promise;
      built = true;
    });
    const isBuilt = () => Promise.resolve(built);

    const fromShell = sandbox.buildOnce('setup:abc', build, { isBuilt });
    await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(1));
    const fromRun = worker.buildOnce('setup:abc', build, { isBuilt });
    finish.resolve();
    await Promise.all([fromShell, fromRun]);

    expect(build).toHaveBeenCalledTimes(1);
  });

  it('makes the second process wait until the first build ends', async () => {
    const order: string[] = [];
    const finish = deferred();
    const first = sandbox.buildOnce('setup:abc', async () => {
      order.push('first started');
      await finish.promise;
      order.push('first ended');
    });
    await vi.waitFor(() => expect(order).toEqual(['first started']));

    const second = worker.buildOnce('setup:abc', () => {
      order.push('second started');
      return Promise.resolve();
    });
    await new Promise((done) => setTimeout(done, 5 * TIMING.pollMs));
    expect(order).toEqual(['first started']);

    finish.resolve();
    await Promise.all([first, second]);
    expect(order).toEqual(['first started', 'first ended', 'second started']);
  });

  it('builds again after waiting when the other build failed', async () => {
    const failing = sandbox.buildOnce('setup:abc', () =>
      Promise.reject(new Error('apt down')),
    );
    const build = vi.fn(() => Promise.resolve());
    const retry = worker.buildOnce('setup:abc', build, {
      isBuilt: () => Promise.resolve(false),
    });

    await expect(failing).rejects.toThrow('apt down');
    await retry;
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('lets different tags build at the same time', async () => {
    const finish = deferred();
    const first = sandbox.buildOnce('setup:abc', () => finish.promise);
    const other = vi.fn(() => Promise.resolve());
    await worker.buildOnce('setup:def', other);
    expect(other).toHaveBeenCalled();
    finish.resolve();
    await first;
  });

  it('shares one build between callers in the same process', async () => {
    const finish = deferred();
    const build = vi.fn(() => finish.promise);
    const a = sandbox.buildOnce('setup:abc', build);
    const b = sandbox.buildOnce('setup:abc', build);
    expect(sandbox.inFlight('setup:abc')).toBeDefined();
    finish.resolve();
    await Promise.all([a, b]);
    expect(build).toHaveBeenCalledTimes(1);
    expect(sandbox.inFlight('setup:abc')).toBeUndefined();
  });

  it('locks a rebuild on the real tag, so it waits for a normal build in another process', async () => {
    const order: string[] = [];
    const finish = deferred();
    const normal = sandbox.buildOnce('setup:abc', async () => {
      order.push('normal');
      await finish.promise;
    });
    await vi.waitFor(() => expect(order).toEqual(['normal']));
    const rebuild = worker.buildOnce(
      'setup:abc#nocache',
      () => {
        order.push('rebuild');
        return Promise.resolve();
      },
      { lockTag: 'setup:abc' },
    );
    await new Promise((done) => setTimeout(done, 5 * TIMING.pollMs));
    expect(order).toEqual(['normal']);
    finish.resolve();
    await Promise.all([normal, rebuild]);
    expect(order).toEqual(['normal', 'rebuild']);
  });

  it('releases the lock when the build ends', async () => {
    await sandbox.buildOnce('setup:abc', () => Promise.resolve());
    await expect(
      store.acquire(buildLockKey('setup:abc'), 'someone', 1000),
    ).resolves.toBe(true);
  });

  it('keeps renewing the lock through a long build', async () => {
    const finish = deferred();
    const running = sandbox.buildOnce('setup:abc', () => finish.promise);
    // Longer than the lock lasts unrenewed
    await new Promise((done) => setTimeout(done, TIMING.ttlMs * 2));
    await expect(
      store.acquire(buildLockKey('setup:abc'), 'someone', 1000),
    ).resolves.toBe(false);
    finish.resolve();
    await running;
  });

  it('takes over a lock whose holder died, once it expires', async () => {
    // A process that took the lock and never renewed or released it
    await store.acquire(buildLockKey('setup:abc'), 'dead', TIMING.ttlMs);
    const build = vi.fn(() => Promise.resolve());
    await worker.buildOnce('setup:abc', build);
    expect(build).toHaveBeenCalled();
  });

  it('builds without the lock when Redis does not answer', async () => {
    const stuck: BuildLockStore = {
      acquire: () => new Promise<boolean>(() => undefined),
      renew: () => Promise.resolve(true),
      release: () => Promise.resolve(),
    };
    const build = vi.fn(() => Promise.resolve());
    await new ImageBuildCoordinator(() => stuck, TIMING).buildOnce(
      'setup:abc',
      build,
    );
    expect(build).toHaveBeenCalled();
  });

  it('builds without the lock when Redis fails, and still passes on the build error', async () => {
    const broken: BuildLockStore = {
      acquire: () => Promise.reject(new Error('ECONNREFUSED')),
      renew: () => Promise.resolve(true),
      release: () => Promise.resolve(),
    };
    await expect(
      new ImageBuildCoordinator(() => broken, TIMING).buildOnce(
        'setup:abc',
        () => Promise.reject(new Error('build failed')),
      ),
    ).rejects.toThrow('build failed');
  });

  it('finishes the build when the lock cannot be renewed or released', async () => {
    const flaky: BuildLockStore = {
      acquire: () => Promise.resolve(true),
      renew: () => Promise.reject(new Error('reset')),
      release: () => Promise.reject(new Error('reset')),
    };
    const lost: BuildLockStore = {
      ...flaky,
      renew: () => Promise.resolve(false),
    };
    for (const lockStore of [flaky, lost]) {
      await new ImageBuildCoordinator(() => lockStore, TIMING).buildOnce(
        'setup:abc',
        () => new Promise((done) => setTimeout(done, TIMING.renewMs * 2)),
      );
    }
  });
});

describe('redisBuildLockStore', () => {
  const set = vi.fn<BuildLockRedis['set']>();
  const evalScript = vi.fn<BuildLockRedis['eval']>();
  const store = redisBuildLockStore({ set, eval: evalScript });

  beforeEach(() => vi.clearAllMocks());

  it('takes the lock with SET NX PX', async () => {
    set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);
    await expect(store.acquire('k', 'me', 500)).resolves.toBe(true);
    await expect(store.acquire('k', 'me', 500)).resolves.toBe(false);
    expect(set).toHaveBeenCalledWith('k', 'me', 'PX', 500, 'NX');
  });

  it('renews and releases only its own lock', async () => {
    evalScript.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await expect(store.renew('k', 'me', 500)).resolves.toBe(true);
    await expect(store.renew('k', 'me', 500)).resolves.toBe(false);
    expect(evalScript).toHaveBeenCalledWith(
      expect.stringContaining('pexpire'),
      1,
      'k',
      'me',
      500,
    );

    evalScript.mockResolvedValueOnce(1);
    await store.release('k', 'me');
    expect(evalScript).toHaveBeenLastCalledWith(
      expect.stringContaining("redis.call('del'"),
      1,
      'k',
      'me',
    );
  });
});
