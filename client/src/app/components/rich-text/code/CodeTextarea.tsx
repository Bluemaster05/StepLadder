'use client';

import { useId, useRef, type KeyboardEvent } from 'react';
import { useDraft } from '../useDraft';
import { HighlightedCode } from './HighlightedCode';
import { CODE_INDENT } from './languages';
import styles from './code.module.css';

const MIN_ROWS = 5;
const MAX_ROWS = 20;

interface CodeTextareaProps {
  value: string;
  language: string;
  label: string;
  onChange: (code: string) => void;
}

/**
 * A textarea with syntax colors: the colored code is drawn in a layer behind it, and its own text
 * is transparent. Tab indents and Shift+Tab outdents; after Escape, Tab moves on as usual.
 */
export function CodeTextarea({ value, language, label, onChange }: CodeTextareaProps) {
  const [code, setCode] = useDraft(value, onChange);
  const colorsRef = useRef<HTMLDivElement>(null);
  const escaped = useRef(false);
  const hintId = useId();

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const wasEscaped = escaped.current;
    // Shift is pressed before Tab when leaving backwards
    if (event.key !== 'Shift') escaped.current = event.key === 'Escape';
    // Tells a dialog around the editor to stay open the first time
    if (event.key === 'Escape' && !wasEscaped) event.preventDefault();
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey || wasEscaped) return;
    event.preventDefault();
    indent(event.currentTarget, event.shiftKey);
  };

  return (
    <div className={styles.textareaFrame}>
      <div ref={colorsRef} aria-hidden="true" className={`${styles.layer} ${styles.colors}`}>
        <HighlightedCode code={code} language={language} />
        {/* Keeps a trailing empty line as tall as it is in the textarea */}
        {'\n'}
      </div>
      <textarea
        value={code}
        onChange={(event) => setCode(event.target.value)}
        onKeyDown={handleKeyDown}
        onScroll={(event) => {
          if (!colorsRef.current) return;
          colorsRef.current.scrollTop = event.currentTarget.scrollTop;
          colorsRef.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={Math.min(MAX_ROWS, Math.max(MIN_ROWS, code.split('\n').length + 1))}
        aria-label={label}
        aria-describedby={hintId}
        className={`${styles.layer} ${styles.textarea}`}
      />
      <span id={hintId} className={styles.srOnly}>
        {/* COPY-AUDIT: claude-opus */}
        Tab indents. Press Escape, then Tab, to leave the code.
      </span>
    </div>
  );
}

/** Indents (or outdents) at the caret, or every selected line. */
function indent(textarea: HTMLTextAreaElement, outdent: boolean) {
  const { value, selectionStart: start, selectionEnd: end } = textarea;
  if (!outdent && start === end) {
    insertText(textarea, CODE_INDENT);
    return;
  }

  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = value.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split('\n');
  const leading = new RegExp(`^ {1,${CODE_INDENT.length}}`);
  const changed = lines.map((line) =>
    outdent ? line.replace(leading, '') : CODE_INDENT + line
  );
  const replacement = changed.join('\n');
  if (replacement === lines.join('\n')) return;

  textarea.setSelectionRange(lineStart, lineEnd);
  insertText(textarea, replacement);
  if (start === end) {
    // A caret stays where it was, minus what was removed in front of it
    const caret = Math.max(lineStart, start - (lines[0].length - changed[0].length));
    textarea.setSelectionRange(caret, caret);
  } else {
    textarea.setSelectionRange(lineStart, lineStart + replacement.length);
  }
}

/** Replaces the selection in a way the browser's undo and React's onChange both see. */
function insertText(textarea: HTMLTextAreaElement, text: string) {
  // execCommand is deprecated but still the only way to edit a textarea with native undo
  if (document.execCommand?.(text ? 'insertText' : 'delete', false, text)) return;
  textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}
