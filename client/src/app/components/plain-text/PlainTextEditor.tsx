'use client';

import React from 'react';
import styles from './plain-text.module.css';

export interface PlainTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeight?: string;
  maxHeight?: string;
  className?: string;
  ariaLabel?: string;
  showStats?: boolean;
}

export const PlainTextEditor: React.FC<PlainTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Type your plain text response here...',
  disabled = false,
  minHeight = '140px',
  maxHeight = '320px',
  className,
  ariaLabel = 'Plain text editor',
  showStats = true,
}) => {
  const lineCount = value ? value.split('\n').length : 0;
  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
  const charCount = value.length;

  return (
    <div className={`${styles.editorContainer} ${className ?? ''}`}>
      <textarea
        className={styles.editorTextarea}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        style={{ minHeight, maxHeight }}
        rows={6}
      />
      {showStats && (
        <div className={styles.editorFooter}>
          <span className={styles.editorHint}>Plain Text Format</span>
          <div className={styles.editorStats}>
            <span>{lineCount} {lineCount === 1 ? 'line' : 'lines'}</span>
            <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
            <span>{charCount} {charCount === 1 ? 'char' : 'chars'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
