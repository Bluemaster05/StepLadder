'use client';

import { Skeleton, SkeletonRegion, skeletonLineWidth, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { ShowMore } from '@/app/components/pager';
import type { AgentToolCallDto } from '@/lib/api/agent-access.api';
import styles from './playground.module.css';
import { LoadError } from '@/app/components/load-error';

export interface AgentActivityViewProps {
  calls: AgentToolCallDto[];
  loading: boolean;
  error: string | null;
  /** The Coding agents page, to connect one. */
  agentsHref: string;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
}

/** A call's arguments on one line, e.g. `labId: 3, sampleIds: [1, 2]`. */
function argsSummary(args: unknown): string {
  if (typeof args !== 'object' || args === null) return '';
  const parts = Object.entries(args).map(([key, value]) => {
    const text = typeof value === 'string' ? JSON.stringify(value) : JSON.stringify(value) ?? '';
    return `${key}: ${text.length > 60 ? `${text.slice(0, 60)}…` : text}`;
  });
  const line = parts.join(', ');
  return line.length > 160 ? `${line.slice(0, 160)}…` : line;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return '';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

/** Pretty JSON when the text is JSON, else the text as is. */
function prettyResult(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return text;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
}

/** What coding agents did in this lab over MCP, newest first, as it happens. */
export function AgentActivityView({
  calls,
  loading,
  error,
  agentsHref,
  hasOlder,
  loadingOlder,
  onLoadOlder,
}: AgentActivityViewProps) {
  // UI-only: which call is opened up
  const [openId, setOpenId] = useState<number | null>(null);

  return (
    <section className={configStyles.panel} aria-labelledby="agent-activity-title">
      <h2 id="agent-activity-title" className={configStyles.sectionTitle}>
        Agent activity
      </h2>

      {loading ? (
        <SkeletonRegion label="Loading activity...">
          <div className={styles.activityList}>
            {skeletonRows(5).map((row) => (
              <div key={row} className={styles.activityItem} style={skeletonOrder(row)}>
                <div className={styles.activityRow}>
                  <Skeleton width="8ch" />
                  <Skeleton width="12ch" />
                  <Skeleton variant="pill" width="48px" height="20px" />
                  <Skeleton width={skeletonLineWidth(row)} />
                  <Skeleton width="14ch" />
                </div>
              </div>
            ))}
          </div>
        </SkeletonRegion>
      ) : error ? (
        <LoadError message={error} />
      ) : calls.length === 0 ? (
        <div className={configStyles.emptyState}>
          No agent activity yet. <AppLink href={agentsHref}>Connect a coding agent</AppLink>
        </div>
      ) : (
        <ol className={styles.activityList}>
          {calls.map((call) => {
            const open = openId === call.id;
            const state = call.ok === null ? 'running' : call.ok ? 'ok' : 'error';
            return (
              <li key={call.id} className={styles.activityItem}>
                <button
                  type="button"
                  className={styles.activityRow}
                  onClick={() => setOpenId(open ? null : call.id)}
                  aria-expanded={open}
                >
                  <span className={styles.activityTime}>{formatTime(call.createdAt)}</span>
                  <span className={`${configStyles.mono} ${styles.activityTool}`}>{call.tool}</span>
                  <span
                    className={`${configStyles.tag} ${styles.activityState} ${state === 'error' ? configStyles.tagWarning : ''} ${state === 'running' ? styles.activityRunning : ''}`}
                  >
                    {state === 'running' ? 'Running' : state === 'ok' ? 'Done' : 'Error'}
                  </span>
                  <span className={styles.activityArgs}>{argsSummary(call.args)}</span>
                  <span className={styles.activityMeta}>
                    {formatDuration(call.durationMs)}
                    {call.durationMs !== null && ' · '}
                    {call.tokenName}
                  </span>
                </button>
                {open && (
                  <div className={styles.activityDetails}>
                    <span className={configStyles.label}>Arguments</span>
                    <pre className={configStyles.codeBlock}>{JSON.stringify(call.args ?? {}, null, 2)}</pre>
                    <span className={configStyles.label}>{state === 'error' ? 'Error' : 'Reply'}</span>
                    <pre className={configStyles.codeBlock}>
                      {call.result === null ? 'Still running...' : prettyResult(call.result) || '(empty)'}
                    </pre>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {hasOlder && (
        <ShowMore onClick={onLoadOlder} loading={loadingOlder}>
          Load older activity
        </ShowMore>
      )}
    </section>
  );
}
