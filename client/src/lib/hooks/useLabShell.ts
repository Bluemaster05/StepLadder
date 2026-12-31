'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  changeSessionStage,
  endSession,
  getActiveSession,
  getSession,
  getSessionImageLogs,
  openShell,
  resetSession,
  startSession,
  type SandboxImageLogsDto,
  type SandboxSessionDto,
  type ShellContainer,
} from '@/lib/api/sandbox-sessions.api';
import {
  MAX_SHELL_TERMINALS,
  hasStudentContainer,
  type SandboxStage,
  type ShellTerminalTab,
} from '@/app/components/playground/types';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('lab-shell');

// While the container starts or changes step, its session is checked this often
const BUSY_POLL_MS = 1500;
// While it's open, this often, to notice when it ends on its own (idle, time limit)
const OPEN_POLL_MS = 30_000;

const NO_TERMINALS: Record<ShellContainer, number | null> = { GRADER: null, STUDENT: null };

export type ShellAction = 'start' | 'stage' | 'reset' | 'end' | 'restart';

/**
 * A lab's playground shell: the teacher's session (started on one sample), the step its
 * container is at, its terminals and the actions on it. Terminals connect over WebSockets the
 * hook owns; the presenters only draw them.
 */
export function useLabShell(
  labId: number,
  sampleIds: number[],
  onRunStarted: () => void,
  /** Whether a new shell keeps student code in its own container. */
  isolated: boolean
) {
  const [shellEnabled, setShellEnabled] = useState(true);
  const [session, setSession] = useState<SandboxSessionDto | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<number | null>(null);
  const [startStage, setStartStage] = useState<SandboxStage>('WORKSPACE');
  const [busy, setBusy] = useState<ShellAction | null>(null);
  const [terminals, setTerminals] = useState<ShellTerminalTab[]>([]);
  // The container shown, and the terminal picked in each
  const [container, setContainer] = useState<ShellContainer>('GRADER');
  const [active, setActive] = useState<Record<ShellContainer, number | null>>(NO_TERMINALS);
  const [imageLogs, setImageLogs] = useState<SandboxImageLogsDto | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const nextKey = useRef(1);
  const nextNumber = useRef({ GRADER: 1, STUDENT: 1 });
  // The status last seen, so a terminal opens only as the session becomes ready
  const lastStatus = useRef<SandboxSessionDto['status'] | null>(null);
  // The terminals as of now, for callbacks and cleanup; every change goes through commit
  const terminalsRef = useRef<ShellTerminalTab[]>([]);
  const commit = useCallback((list: ShellTerminalTab[]) => {
    terminalsRef.current = list;
    setTerminals(list);
  }, []);

  const sessionId = session?.id ?? null;
  const status = session?.status ?? null;
  // The choice, or the first sample when there's none or its sample was deleted
  const sampleId =
    selectedSampleId !== null && sampleIds.includes(selectedSampleId) ? selectedSampleId : (sampleIds[0] ?? null);

  const closeAllTerminals = useCallback(() => {
    for (const terminal of terminalsRef.current) terminal.connection.close();
    commit([]);
    setActive(NO_TERMINALS);
    setContainer('GRADER');
  }, [commit]);

  // Close the sockets when leaving the page; the session itself ends when idle
  useEffect(() => closeAllTerminals, [closeAllTerminals]);

  const openTerminal = useCallback(
    (id: number, inContainer: ShellContainer) => {
      const key = nextKey.current++;
      const label = `Terminal ${nextNumber.current[inContainer]++}`;
      const connection = openShell(id, inContainer, (state, message) =>
        commit(terminalsRef.current.map((t) => (t.key === key ? { ...t, state, message } : t)))
      );
      commit([
        ...terminalsRef.current,
        { key, label, container: inContainer, connection, state: 'connecting', message: null },
      ]);
      setActive((current) => ({ ...current, [inContainer]: key }));
    },
    [commit]
  );

  /**
   * Take a fresh copy of the session. An ended one closes the terminals. One that just became
   * ready gets a terminal when none is open, e.g. after a step that started a fresh container
   * (whose old terminals closed with the old one).
   */
  const applySession = useCallback(
    (next: SandboxSessionDto | null) => {
      const was = lastStatus.current;
      lastStatus.current = next?.status ?? null;
      setSession(next);
      if (!next || next.status === 'ENDED') {
        if (terminalsRef.current.length > 0) closeAllTerminals();
      } else if (
        next.status === 'READY' &&
        was !== 'READY' &&
        terminalsRef.current.every((t) => t.state === 'closed')
      ) {
        closeAllTerminals();
        openTerminal(next.id, 'GRADER');
      }
    },
    [closeAllTerminals, openTerminal]
  );

  useEffect(() => {
    if (!Number.isFinite(labId)) return;
    let cancelled = false;
    void getActiveSession(labId).then((res) => {
      if (cancelled || !res.success) return;
      setShellEnabled(res.data.shellEnabled);
      applySession(res.data.session);
      if (res.data.session) setSelectedSampleId(res.data.session.sampleId);
    });
    return () => {
      cancelled = true;
    };
  }, [labId, applySession]);

  // Poll quickly while it starts or changes step, then now and then to notice it ending
  useEffect(() => {
    if (sessionId === null || status === 'ENDED') return;
    const timer = window.setInterval(
      () => {
        void getSession(sessionId).then((res) => {
          if (res.success) applySession(res.data);
        });
      },
      status === 'STARTING' || status === 'CHANGING' ? BUSY_POLL_MS : OPEN_POLL_MS
    );
    return () => window.clearInterval(timer);
  }, [sessionId, status, applySession]);

  // For the time left
  useEffect(() => {
    if (status !== 'READY') return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [status]);

  const act = useCallback(async (action: ShellAction, run: () => Promise<void>) => {
    actionError.clear();
    setBusy(action);
    try {
      await run();
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setBusy(null);
      setNow(Date.now());
    }
  }, []);

  /** Start a session (ending any other), then show it, or the error it recorded. */
  const start = useCallback(
    async (onSample: number, stage: SandboxStage, inIsolation: boolean) => {
      closeAllTerminals();
      setImageLogs(null);
      const res = await startSession(labId, onSample, stage, inIsolation);
      if (res.success) applySession(res.data);
      else {
        actionError.show(res.error.message);
        // A failed start is recorded on a session; show it
        const active = await getActiveSession(labId);
        if (active.success) applySession(active.data.session);
      }
    },
    [applySession, closeAllTerminals, labId]
  );

  const onStart = useCallback(() => {
    if (sampleId === null) return;
    void act('start', () => start(sampleId, startStage, isolated));
  }, [act, isolated, sampleId, start, startStage]);

  /** Start over on the lab's current settings: same sample and step, a new session. */
  const onRestartOnLatest = useCallback(() => {
    if (!session) return;
    const stage = session.stage === 'RUN' ? 'WORKSPACE' : session.stage;
    void act('restart', () => start(session.sampleId, stage, session.isolated));
  }, [act, session, start]);

  const onChangeStage = useCallback(
    (stage: SandboxStage) => {
      if (sessionId === null) return;
      void act('stage', async () => {
        const res = await changeSessionStage(sessionId, stage);
        if (!res.success) {
          actionError.show(res.error.message);
          return;
        }
        applySession(res.data);
        if (stage === 'RUN') onRunStarted();
      });
    },
    [act, applySession, onRunStarted, sessionId]
  );

  const onReset = useCallback(() => {
    if (sessionId === null) return;
    void act('reset', async () => {
      const res = await resetSession(sessionId);
      if (res.success) applySession(res.data);
      else actionError.show(res.error.message);
    });
  }, [act, applySession, sessionId]);

  const onEnd = useCallback(() => {
    if (sessionId === null) return;
    void act('end', async () => {
      const res = await endSession(sessionId);
      if (res.success) applySession(res.data);
      else actionError.show(res.error.message);
    });
  }, [act, applySession, sessionId]);

  const onLoadImageLogs = useCallback(() => {
    if (sessionId === null) return;
    void getSessionImageLogs(sessionId).then((res) => {
      if (res.success) setImageLogs(res.data);
      else actionError.show(res.error.message);
    });
  }, [sessionId]);

  const newTerminal = useCallback(
    (inContainer: ShellContainer) => {
      const open = terminalsRef.current.filter((t) => t.container === inContainer);
      if (sessionId === null || open.length >= MAX_SHELL_TERMINALS) return;
      // Refreshes the sign-in first if it expired; the socket can't
      void getSession(sessionId).then((res) => {
        if (!res.success) {
          actionError.show(res.error.message);
          return;
        }
        if (res.data.status !== 'READY') {
          applySession(res.data);
          return;
        }
        setSession(res.data);
        if (inContainer === 'GRADER' || hasStudentContainer(res.data)) openTerminal(res.data.id, inContainer);
      });
    },
    [sessionId, openTerminal, applySession]
  );

  /** Show the other container's terminals, opening its first one. */
  const onSelectContainer = useCallback(
    (next: ShellContainer) => {
      if (next === container) return;
      setContainer(next);
      if (terminalsRef.current.every((t) => t.container !== next)) newTerminal(next);
    },
    [container, newTerminal]
  );

  const onCloseTerminal = useCallback(
    (key: number) => {
      const terminal = terminalsRef.current.find((t) => t.key === key);
      terminal?.connection.close();
      if (!terminal) return;
      const rest = terminalsRef.current.filter((t) => t.key !== key);
      commit(rest);
      const last = rest.filter((t) => t.container === terminal.container).at(-1)?.key ?? null;
      setActive((current) =>
        current[terminal.container] === key ? { ...current, [terminal.container]: last } : current
      );
    },
    [commit]
  );

  /** Fetch the session again now, e.g. after a coding agent opened or moved one. */
  const refresh = useCallback(async () => {
    const res = await getActiveSession(labId);
    if (!res.success) return;
    setShellEnabled(res.data.shellEnabled);
    applySession(res.data.session);
    if (res.data.session) setSelectedSampleId(res.data.session.sampleId);
  }, [labId, applySession]);

  return {
    refresh,
    shellEnabled,
    session,
    /** A session that's starting, open or changing step. */
    isOpen: session !== null && session.status !== 'ENDED',
    now,
    selectedSampleId: sampleId,
    onSelectSample: setSelectedSampleId,
    startStage,
    onSelectStartStage: setStartStage,
    busy,
    terminals,
    container,
    onSelectContainer,
    activeTerminal: active[container],
    onSelectTerminal: (key: number) => setActive((current) => ({ ...current, [container]: key })),
    imageLogs,
    onLoadImageLogs,
    onStart,
    onRestartOnLatest,
    onChangeStage,
    onReset,
    onEnd,
    onNewTerminal: () => newTerminal(container),
    onCloseTerminal,
  };
}
