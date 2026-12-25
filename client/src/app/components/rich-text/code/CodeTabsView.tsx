'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import type { CodeTab } from '../nodeAttrs';
import { HighlightedCode } from './HighlightedCode';
import styles from './code.module.css';

/** Code files to read, one tab each. Arrow keys move between the tabs. */
export function CodeTabsView({ tabs }: { tabs: CodeTab[] }) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const active = Math.min(selected, tabs.length - 1);
  const current = tabs[active];
  if (!current) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (active + step + tabs.length) % tabs.length;
    setSelected(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  return (
    <>
      {/* COPY-AUDIT: claude-opus */}
      <div role="tablist" aria-label="Code files" className={styles.tabRow}>
        {tabs.map((tab, index) => (
          <button
            key={index}
            id={`${id}-tab-${index}`}
            role="tab"
            type="button"
            aria-selected={index === active}
            aria-controls={`${id}-panel`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setSelected(index)}
            onKeyDown={handleKeyDown}
            className={`${styles.tab} ${index === active ? styles.tabActive : ''}`}
          >
            {/* COPY-AUDIT: claude-opus */}
            {tab.label || 'Untitled'}
          </button>
        ))}
      </div>
      {/* Focusable, so long lines can be scrolled with the keyboard */}
      <pre
        key={active}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${active}`}
        tabIndex={0}
        className={styles.code}
      >
        <code>
          <HighlightedCode code={current.code} language={current.language} />
        </code>
      </pre>
    </>
  );
}
