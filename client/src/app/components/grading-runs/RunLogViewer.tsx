'use client';

import { useState } from 'react';
import styles from './grading-runs.module.css';

export interface RunLogTab {
  key: string;
  label: string;
  content: string | null;
  truncated?: boolean;
  emptyText: string;
}

const LIMIT_TEXT = 'Only the first 256 KB was kept.';

/**
 * Tabbed, plain-text view of a run's output. Output comes from the grader and the student's
 * code, so it is only ever rendered as text, never as HTML.
 */
export function RunLogViewer({ tabs, initialKey }: { tabs: RunLogTab[]; initialKey?: string }) {
  const [activeKey, setActiveKey] = useState(initialKey ?? tabs[0]?.key);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];
  if (!active) return null;

  const copy = async () => {
    if (!active.content) return;
    try {
      await navigator.clipboard.writeText(active.content);
      setCopiedKey(active.key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard can be blocked (e.g. insecure context); the text is still selectable
    }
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
              <span className={styles.logTabCount}>{tab.content.split('\n').filter(Boolean).length} lines</span>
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
              <span>{active.truncated ? LIMIT_TEXT : `${active.content.length.toLocaleString()} characters`}</span>
              <button type="button" className={styles.button} onClick={copy}>
                {copiedKey === active.key ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className={styles.logPre}>{active.content}</pre>
          </>
        ) : (
          <p className={styles.logEmpty}>{active.emptyText}</p>
        )}
      </div>
    </div>
  );
}
