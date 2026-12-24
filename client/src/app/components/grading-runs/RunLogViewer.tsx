'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './grading-runs.module.css';
import { copyText } from '@/lib/clipboard';

export interface RunLogTab {
  key: string;
  label: string;
  content: string | null;
  truncated?: boolean;
  emptyText: string;
  /** Still being written (a run in progress): stays scrolled to the bottom as it grows. */
  live?: boolean;
}

const LIMIT_TEXT = 'Truncated at 256 KB.';

/**
 * Tabbed, plain-text view of a run's output. Output comes from the grader and the student's
 * code, so it is only ever rendered as text, never as HTML.
 */
function lineCount(content: string): string {
  const count = content.split('\n').filter(Boolean).length;
  return `${count} ${count === 1 ? 'line' : 'lines'}`;
}

export function RunLogViewer({ tabs, initialKey }: { tabs: RunLogTab[]; initialKey?: string }) {
  const [activeKey, setActiveKey] = useState(initialKey ?? tabs[0]?.key);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const pre = useRef<HTMLPreElement>(null);
  // Whether to keep up with new output: until the reader scrolls up, and again once back down
  const following = useRef(true);
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];
  const liveContent = active?.live ? active.content : null;

  useEffect(() => {
    const element = pre.current;
    if (liveContent !== null && element && following.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [liveContent]);

  if (!active) return null;

  const copy = async () => {
    if (!active.content) return;
    if (!(await copyText(active.content))) return;
    setCopiedKey(active.key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div>
      <div className={styles.logTabs} role="tablist" aria-label="Run output">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`log-tab-${tab.key}`}
            aria-selected={tab.key === active.key}
            aria-controls={`log-panel-${tab.key}`}
            className={`${styles.logTab} ${tab.key === active.key ? styles.logTabActive : ''}`}
            onClick={() => setActiveKey(tab.key)}
          >
            {tab.label}
            {tab.content ? (
              <span className={styles.logTabCount}>{lineCount(tab.content)}</span>
            ) : null}
          </button>
        ))}
      </div>
      <div
        className={styles.logBody}
        role="tabpanel"
        id={`log-panel-${active.key}`}
        aria-labelledby={`log-tab-${active.key}`}
      >
        {active.content ? (
          <>
            <div className={styles.logToolbar}>
              <span>
                {active.live && <span className={styles.logLive}>Live · </span>}
                {active.truncated ? LIMIT_TEXT : `${active.content.length.toLocaleString()} characters`}
              </span>
              <button type="button" className={styles.button} onClick={copy}>
                {copiedKey === active.key ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre
              ref={pre}
              className={styles.logPre}
              onScroll={(e) => {
                const el = e.currentTarget;
                following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              }}
            >
              {active.content}
            </pre>
          </>
        ) : (
          <p className={styles.logEmpty}>{active.emptyText}</p>
        )}
      </div>
    </div>
  );
}
