import { parseControl, reapReason } from './session-manager.service';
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
