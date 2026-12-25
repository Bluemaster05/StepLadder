'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import type { KeyboardEvent } from 'react';
import { isVideoSrc, stringAttr } from '../nodeAttrs';
import { useDraft } from '../useDraft';
import styles from './media.module.css';

/** Enter would submit the form around the editor. */
function ignoreEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.preventDefault();
}

/** A video player; when editing, with its address and description above it. */
export function VideoNodeView({
  node,
  editor,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const src = stringAttr(node.attrs, 'src').trim();
  const title = stringAttr(node.attrs, 'title');
  const [srcDraft, setSrcDraft] = useDraft(stringAttr(node.attrs, 'src'), (next) =>
    updateAttributes({ src: next })
  );
  const [titleDraft, setTitleDraft] = useDraft(title, (next) => updateAttributes({ title: next }));

  const player = isVideoSrc(src) && (
    <video
      // Makes browsers show the first frame before playing
      src={src.includes('#') ? src : `${src}#t=0.1`}
      controls
      playsInline
      preload="metadata"
      aria-label={title || 'Video'}
      className={styles.video}
    />
  );

  if (!editor.isEditable) {
    return <NodeViewWrapper contentEditable={false}>{player}</NodeViewWrapper>;
  }
  return (
    <NodeViewWrapper
      contentEditable={false}
      className={`${styles.panel} ${selected ? styles.panelSelected : ''}`}
    >
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>Video</span>
        <button type="button" onClick={deleteNode} className={styles.textBtn}>
          Remove video
        </button>
      </div>
      <input
        type="url"
        aria-label="Video URL"
        placeholder="Video URL (MP4 or WebM)"
        value={srcDraft}
        onChange={(event) => setSrcDraft(event.target.value)}
        onKeyDown={ignoreEnter}
        className={styles.input}
      />
      <input
        type="text"
        aria-label="Video description"
        placeholder="Description for screen readers"
        value={titleDraft}
        onChange={(event) => setTitleDraft(event.target.value)}
        onKeyDown={ignoreEnter}
        className={styles.input}
      />
      {player}
    </NodeViewWrapper>
  );
}
