'use client';

import { useState } from 'react';
import type { CodeTab } from '../nodeAttrs';
import { useDraft } from '../useDraft';
import { CodeTextarea } from './CodeTextarea';
import { LanguagePicker } from './LanguagePicker';
import styles from './code.module.css';

interface CodeTabsEditorProps {
  tabs: CodeTab[];
  onChange: (tabs: CodeTab[]) => void;
  /** Removes the whole block */
  onRemove: () => void;
}

/** Adds, renames, removes and edits the files of a codeTabs block. */
export function CodeTabsEditor({ tabs, onChange, onRemove }: CodeTabsEditorProps) {
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, tabs.length - 1);
  const current = tabs[active];

  const addTab = () => {
    // Files in one block are usually in the same language
    const language = current?.language ?? 'text';
    onChange([...tabs, { label: `file${tabs.length + 1}`, language, code: '' }]);
    setSelected(tabs.length);
  };

  const removeTab = () => {
    if (tabs.length <= 1) {
      onRemove();
      return;
    }
    onChange(tabs.filter((_, index) => index !== active));
    setSelected(Math.max(0, active - 1));
  };

  return (
    <>
      <div className={styles.tabRow}>
        {tabs.map((tab, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={index === active}
            onClick={() => setSelected(index)}
            className={`${styles.tab} ${index === active ? styles.tabActive : ''}`}
          >
            {/* COPY-AUDIT: claude-opus */}
            {tab.label || 'Untitled'}
          </button>
        ))}
        <button type="button" onClick={addTab} className={`${styles.tab} ${styles.addTab}`}>
          {/* COPY-AUDIT: claude-opus */}
          + Add file
        </button>
      </div>
      {current && (
        // The key starts over with fresh drafts when another tab is shown
        <TabFields
          key={`${active}/${tabs.length}`}
          tab={current}
          onChange={(patch) =>
            onChange(tabs.map((tab, index) => (index === active ? { ...tab, ...patch } : tab)))
          }
        />
      )}
      <div className={styles.footer}>
        <button type="button" onClick={removeTab} className={styles.removeBtn}>
          {/* COPY-AUDIT: claude-opus */}
          {tabs.length <= 1 ? 'Remove code' : 'Remove file'}
        </button>
      </div>
    </>
  );
}

function TabFields({
  tab,
  onChange,
}: {
  tab: CodeTab;
  onChange: (patch: Partial<CodeTab>) => void;
}) {
  const [label, setLabel] = useDraft(tab.label, (next) => onChange({ label: next }));
  return (
    <>
      <div className={styles.fields}>
        <label className={styles.field}>
          {/* COPY-AUDIT: claude-opus */}
          File name
          <input
            type="text"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            // Enter would submit the form around the editor
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            className={styles.input}
          />
        </label>
        <LanguagePicker value={tab.language} onChange={(language) => onChange({ language })} />
      </div>
      <CodeTextarea
        value={tab.code}
        language={tab.language}
        // COPY-AUDIT: claude-opus
        label={`Code for ${label || 'untitled file'}`}
        onChange={(code) => onChange({ code })}
      />
    </>
  );
}
