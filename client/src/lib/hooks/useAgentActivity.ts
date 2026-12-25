'use client';

import { useEffect, useRef, useState } from 'react';
import { getLabAgentActivity, type AgentToolCallDto } from '@/lib/api/agent-access.api';
import { actionErrors } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('agent-activity');

/** How often the lab page checks for new agent calls. */
const POLL_MS = 3000;

/**
 * The MCP calls coding agents make in a lab, kept up to date. `onFinished` hears about calls
 * that finish while the page is open (not ones from before), so the page can reload what
 * they changed.
 */
export function useAgentActivity(labId: number, onFinished: (calls: AgentToolCallDto[]) => void) {
  const [calls, setCalls] = useState<AgentToolCallDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The lab is gone, e.g. the agent deleted it: polling stops
  const [gone, setGone] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const callsRef = useRef<AgentToolCallDto[]>([]);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  useEffect(() => {
    if (!Number.isFinite(labId)) return;
    let cancelled = false;
    let timer: number | undefined;
    let first = true;
    callsRef.current = [];

    const poll = async () => {
      // A hidden tab doesn't need to know yet; it catches up when shown
      if (document.hidden && !first) return;
      const known = callsRef.current;
      const newest = known[0]?.id;
      const running = known.filter((c) => c.ok === null).map((c) => c.id);
      const res = await getLabAgentActivity(labId, first ? {} : { after: newest, refresh: running });
      if (cancelled) return;
      if (!res.success) {
        if (res.error.code === '404') {
          cancelled = true;
          setGone(true);
        }
        setError(res.error.message);
        setLoading(false);
        return;
      }
      setError(null);
      const updated = new Map(res.data.updated.map((c) => [c.id, c]));
      const merged = [...res.data.items, ...known.map((c) => updated.get(c.id) ?? c)];
      if (first) setHasOlder(res.data.hasMore);
      if (!first) {
        const finished = [
          ...res.data.items.filter((c) => c.ok !== null),
          ...res.data.updated.filter((c) => c.ok !== null),
        ];
        if (finished.length > 0) onFinishedRef.current(finished);
      }
      first = false;
      callsRef.current = merged;
      setCalls(merged);
      setLoading(false);
    };

    const tick = () => {
      void poll()
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) timer = window.setTimeout(tick, POLL_MS);
        });
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [labId]);

  const onLoadOlder = async () => {
    const oldest = callsRef.current[callsRef.current.length - 1]?.id;
    if (oldest === undefined) return;
    actionError.clear();
    setLoadingOlder(true);
    const res = await getLabAgentActivity(labId, { before: oldest });
    setLoadingOlder(false);
    if (!res.success) {
      actionError.show(res.error.message);
      return;
    }
    // New calls may have come in at the front while this loaded
    const known = new Set(callsRef.current.map((c) => c.id));
    callsRef.current = [...callsRef.current, ...res.data.items.filter((c) => !known.has(c.id))];
    setCalls(callsRef.current);
    setHasOlder(res.data.hasMore);
  };

  // It asks again every few seconds; calls from before the failure stay on screen
  const hasCalls = calls.length > 0;
  useErrorSnackbar('agent-activity-refresh', hasCalls && !gone ? error : null);

  return {
    calls,
    hasOlder,
    loadingOlder,
    onLoadOlder: () => void onLoadOlder(),
    loading,
    error: hasCalls ? null : error,
    /** The lab no longer exists (an agent may have deleted it). */
    gone,
    /** An agent call is going right now. */
    running: calls.some((c) => c.ok === null),
  };
}
