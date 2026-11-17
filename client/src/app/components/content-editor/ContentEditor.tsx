'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import { CONTENT_FORMAT_LABELS, type ContentDraft, type ContentFormat } from './types';
import styles from './content-editor.module.css';

export interface ContentEditorProps {
  draft: ContentDraft;
  onChange: (draft: ContentDraft) => void;
  /** The formats to offer, in toggle order. */
  formats: ContentFormat[];
  /** Unique prefix for element ids. */
  idPrefix: string;
  /** Accessible name of the text, e.g. "Grading notes". */
  label: string;
  placeholder?: string;
  /** Who the HTML preview shows the page as, e.g. "student view". */
  previewLabel?: string;
  minHeight?: string;
  maxHeight?: string;
  /**
   * Changes when different saved content is loaded, so the rich text editor (which only
   * reads its starting content) starts over.
   */
  resetKey?: string | number;
}

/**
 * Edits teacher-written text in one of several formats: a rich text editor, a plain text
 * box, or an HTML page (upload or paste, with a sandboxed preview).
 */
export function ContentEditor({
  draft,
  onChange,
  formats,
  idPrefix,
  label,
  placeholder = 'Write here...',
  previewLabel = 'student view',
  minHeight = '180px',
  maxHeight = '320px',
  resetKey,
}: ContentEditorProps) {
  const htmlFileInputRef = useRef<HTMLInputElement>(null);
  const [showRawHtml, setShowRawHtml] = useState(false);
  const patch = (changes: Partial<ContentDraft>) => onChange({ ...draft, ...changes });

  const handleHtmlFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') patch({ html: text, htmlFileName: file.name });
    };
    reader.readAsText(file);
  };

  return (
    <div className={styles.editor}>
      {formats.length > 1 && (
        <div className={styles.formatToggle} role="radiogroup" aria-label={`${label} format`}>
          {formats.map((format) => (
            <button
              key={format}
              type="button"
              role="radio"
              aria-checked={draft.format === format}
              className={`${styles.formatBtn} ${draft.format === format ? styles.formatBtnActive : ''}`}
              onClick={() => patch({ format })}
            >
              {CONTENT_FORMAT_LABELS[format]}
            </button>
          ))}
        </div>
      )}

      {draft.format === 'RICH_TEXT' && (
        <RichTextEditor
          key={resetKey}
          initialContent={draft.richText}
          onChange={(json) => patch({ richText: json })}
          placeholder={placeholder}
          minHeight={minHeight}
          maxHeight={maxHeight}
        />
      )}

      {draft.format === 'PLAIN_TEXT' && (
        <textarea
          id={`${idPrefix}-plain`}
          className={styles.plainTextarea}
          style={{ minHeight }}
          value={draft.plain}
          onChange={(e) => patch({ plain: e.target.value })}
          placeholder={placeholder}
          aria-label={label}
        />
      )}

      {draft.format === 'HTML' && (
        <div className={styles.htmlSection}>
          <div className={styles.htmlUploadBox}>
            <input
              ref={htmlFileInputRef}
              id={`${idPrefix}-html-file`}
              type="file"
              accept=".html,.htm"
              className={styles.hiddenInput}
              onChange={handleHtmlFile}
            />
            <div className={styles.htmlUploadActions}>
              <button
                type="button"
                className={styles.htmlUploadBtn}
                onClick={() => htmlFileInputRef.current?.click()}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                <span>{draft.html ? 'Replace HTML file' : 'Upload HTML file'}</span>
              </button>
              {draft.htmlFileName ? (
                <span className={styles.uploadedFileTag}>
                  <span className={styles.uploadedFileName}>{draft.htmlFileName}</span>
                  <button
                    type="button"
                    className={styles.clearFileBtn}
                    onClick={() => patch({ html: '', htmlFileName: null })}
                    aria-label="Remove uploaded HTML file"
                    title="Remove uploaded HTML file"
                  >
                    ✕
                  </button>
                </span>
              ) : (
                <span className={styles.hint}>Upload a .html file, or paste the code.</span>
              )}
            </div>
            <button
              type="button"
              className={styles.rawToggleBtn}
              onClick={() => setShowRawHtml((shown) => !shown)}
              aria-expanded={showRawHtml}
            >
              {showRawHtml ? 'Hide raw HTML' : 'View / edit raw HTML'}
            </button>
          </div>

          {showRawHtml && (
            <textarea
              id={`${idPrefix}-html`}
              className={styles.htmlTextarea}
              rows={6}
              value={draft.html}
              onChange={(e) => patch({ html: e.target.value, htmlFileName: null })}
              placeholder="Paste or type an HTML document..."
              aria-label="Raw HTML"
              spellCheck={false}
            />
          )}

          <div className={styles.previewContainer}>
            <div className={styles.previewHeader}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>Preview ({previewLabel})</span>
            </div>
            <HtmlViewer
              html={draft.html}
              fallbackText="No HTML yet. Upload a .html file or edit the raw HTML to preview it."
              minHeight="200px"
              maxHeight="360px"
            />
          </div>
        </div>
      )}
    </div>
  );
}
