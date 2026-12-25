'use client';

import { useEditorState, type Editor } from '@tiptap/react';
import { imageAlign, imageHasBorder, imageShowsCaption, stringAttr } from '../nodeAttrs';
import { useDraft } from '../useDraft';
import styles from './media.module.css';

/** The selected image's settings, in a row under the toolbar. Nothing when no image is selected. */
export function ImageSettings({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      isImage: current.isActive('image'),
      // Starts the description over when another image is selected
      position: current.state.selection.from,
      alt: stringAttr(current.getAttributes('image'), 'alt'),
      align: imageAlign(current.getAttributes('image')),
      showCaption: imageShowsCaption(current.getAttributes('image')),
      border: imageHasBorder(current.getAttributes('image')),
    }),
  });
  if (!state.isImage) return null;

  const update = (attributes: Record<string, unknown>) =>
    editor.chain().updateAttributes('image', attributes).run();

  return (
    // COPY-AUDIT: claude-opus
    <div role="group" aria-label="Image settings" className={styles.settings}>
      <div className={styles.alignGroup}>
        {/* COPY-AUDIT: claude-opus */}
        <button
          type="button"
          aria-pressed={state.align === 'left'}
          onClick={() => update({ align: 'left' })}
          className={styles.alignBtn}
        >
          Left
        </button>
        {/* COPY-AUDIT: claude-opus */}
        <button
          type="button"
          aria-pressed={state.align === 'center'}
          onClick={() => update({ align: 'center' })}
          className={styles.alignBtn}
        >
          Center
        </button>
      </div>
      <AltInput key={state.position} value={state.alt} onChange={(alt) => update({ alt })} />
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={state.showCaption}
          onChange={(event) => update({ showCaption: event.target.checked })}
        />
        {/* COPY-AUDIT: claude-opus */}
        Show as caption
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={state.border}
          onChange={(event) => update({ border: event.target.checked })}
        />
        {/* COPY-AUDIT: claude-opus */}
        Border
      </label>
    </div>
  );
}

function AltInput({ value, onChange }: { value: string; onChange: (alt: string) => void }) {
  const [draft, setDraft] = useDraft(value, onChange);
  return (
    // COPY-AUDIT: claude-opus
    <input
      type="text"
      aria-label="Image description"
      placeholder="Description"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      // Enter would submit the form around the editor
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
      }}
      className={styles.input}
    />
  );
}
