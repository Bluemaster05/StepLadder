// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as sessions from '@/lib/api/sandbox-sessions.api';
import type { SandboxSessionDto } from '@/lib/api/sandbox-sessions.api';
import { ok } from '@/test/api';
import { useLabShell } from './useLabShell';

vi.mock('@/lib/api/sandbox-sessions.api');

const session = (fields: object = {}) =>
  ok<SandboxSessionDto>({ id: 7, sampleId: 1, status: 'READY', stage: 'WORKSPACE', isolated: true, ...fields });
const sampleIds = [1];
const noop = () => undefined;

async function openShellPage() {
  vi.mocked(sessions.getActiveSession).mockResolvedValue(ok({ shellEnabled: true, session: session().data }));
  const { result } = renderHook(() => useLabShell(1, sampleIds, noop, true));
  await waitFor(() => expect(result.current.terminals).toHaveLength(1));
  return result;
}

beforeEach(() => {
  vi.mocked(sessions.getSession).mockResolvedValue(session());
  vi.mocked(sessions.openShell).mockImplementation(() => ({
    listen: () => noop,
    send: noop,
    resize: noop,
    close: noop,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('switching between the containers of a shell', () => {
  it("opens the student's first terminal, and keeps each side's own", async () => {
    const result = await openShellPage();
    const graderTerminal = result.current.activeTerminal;
    expect(sessions.openShell).toHaveBeenLastCalledWith(7, 'GRADER', expect.any(Function));

    act(() => result.current.onSelectContainer('STUDENT'));
    await waitFor(() => expect(result.current.terminals).toHaveLength(2));
    expect(sessions.openShell).toHaveBeenLastCalledWith(7, 'STUDENT', expect.any(Function));
    expect(result.current.activeTerminal).not.toBe(graderTerminal);

    act(() => result.current.onSelectContainer('GRADER'));
    expect(result.current.activeTerminal).toBe(graderTerminal);
    act(() => result.current.onSelectContainer('STUDENT'));
    await act(async () => undefined);
    expect(sessions.openShell).toHaveBeenCalledTimes(2);
  });

  it("goes back to the grader's when a step replaces the containers", async () => {
    const result = await openShellPage();
    act(() => result.current.onSelectContainer('STUDENT'));
    await waitFor(() => expect(result.current.terminals).toHaveLength(2));

    vi.mocked(sessions.changeSessionStage).mockResolvedValue(session({ status: 'CHANGING', stage: 'SETUP' }));
    await act(async () => result.current.onChangeStage('SETUP'));
    // The server closes both as the old containers go
    act(() => {
      for (const [, , onState] of vi.mocked(sessions.openShell).mock.calls) onState('closed', null);
    });
    vi.mocked(sessions.getActiveSession).mockResolvedValue(
      ok({ shellEnabled: true, session: session({ stage: 'SETUP' }).data })
    );
    await act(() => result.current.refresh());
    expect(result.current.container).toBe('GRADER');
    expect(result.current.terminals.map((t) => t.container)).toEqual(['GRADER']);
  });
});
