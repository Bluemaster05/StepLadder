import type { EntityManager } from '@mikro-orm/postgresql';
import {
  parseControl,
  reapReason,
  SessionManager,
} from './session-manager.service';
import type { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import {
  SANDBOX_IDLE_MINUTES,
  SANDBOX_MAX_MINUTES,
  SandboxSessionEndReasonEnum,
} from '../labs/enums/sandboxSession.enum';

const MINUTE = 60_000;

describe('reapReason', () => {
  const now = 1_800_000_000_000;
  const session = (startedAgo: number, idleFor: number) => ({
    startedAt: new Date(now - startedAgo * MINUTE),
    lastActivityAt: new Date(now - idleFor * MINUTE),
  });

  it('leaves a session in use', () => {
    expect(reapReason(session(10, 1), now, true)).toBeNull();
  });

  it('ends a session idle too long', () => {
    expect(reapReason(session(30, SANDBOX_IDLE_MINUTES), now, true)).toBe(
      SandboxSessionEndReasonEnum.IDLE,
    );
  });

  it('ends a session open too long, even in use', () => {
    expect(reapReason(session(SANDBOX_MAX_MINUTES, 0), now, true)).toBe(
      SandboxSessionEndReasonEnum.MAX_AGE,
    );
  });

  it('ends a session whose container stopped', () => {
    expect(reapReason(session(1, 0), now, false)).toBe(
      SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
    );
  });

  it("doesn't judge a starting session's container", () => {
    expect(reapReason(session(1, 0), now, null)).toBeNull();
  });

  it('leaves a session building its images past the idle limit, up to the age limit', () => {
    expect(reapReason(session(30, 30), now, null)).toBeNull();
    expect(reapReason(session(SANDBOX_MAX_MINUTES, 30), now, null)).toBe(
      SandboxSessionEndReasonEnum.MAX_AGE,
    );
  });
});

describe('SessionManager.end', () => {
  it('records the end without waiting for the container to go', async () => {
    const nativeUpdate = vi.fn().mockResolvedValue(1);
    const fork = { nativeUpdate, count: vi.fn().mockResolvedValue(1) };
    const manager = new SessionManager(
      { fork: () => fork } as unknown as EntityManager,
      {} as GraderImageBuilder,
    );
    let removed = () => {};
    const remove = vi.fn(
      () => new Promise<void>((resolve) => (removed = resolve)),
    );
    const live = {
      container: { remove },
      shells: new Set(),
      jobDir: '/nowhere/lab-session-7',
      graderCopy: '/nowhere/lab-session-7-grader.zip',
      graderFileName: null,
    };
    (manager as unknown as { live: Map<number, unknown> }).live.set(7, live);

    await manager.end(7, SandboxSessionEndReasonEnum.USER);
    expect(nativeUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 7 }),
      expect.objectContaining({ endReason: SandboxSessionEndReasonEnum.USER }),
    );
    expect(remove).toHaveBeenCalled();

    // Shutting down does wait, so no container is left behind
    let down = false;
    const shutdown = manager.onModuleDestroy().then(() => (down = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(down).toBe(false);
    removed();
    await shutdown;
  });
});

describe('parseControl', () => {
  it('reads a resize, clamped to sane sizes', () => {
    expect(parseControl('{"type":"resize","cols":120,"rows":40}')).toEqual({
      cols: 120,
      rows: 40,
    });
    expect(parseControl('{"type":"resize","cols":0,"rows":9999}')).toEqual({
      cols: 1,
      rows: 500,
    });
  });

  it('treats anything else as terminal input', () => {
    expect(parseControl('ls -la\n')).toBeNull();
    expect(parseControl('{ echo hi; }\n')).toBeNull();
    expect(parseControl('{"type":"other"}')).toBeNull();
  });
});
