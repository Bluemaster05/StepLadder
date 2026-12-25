'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { useState } from 'react';
import { imageAlign, imageHasBorder, imageShowsCaption, stringAttr } from '../nodeAttrs';
import { ImageLightbox } from './ImageLightbox';
import styles from './media.module.css';

/** An image with its caption. Readers can click it to see it full size. */
export function ImageNodeView({ node, editor, selected }: ReactNodeViewProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const src = stringAttr(node.attrs, 'src');
  const alt = stringAttr(node.attrs, 'alt');

  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- data: URLs and any http(s) host
    <img
      src={src}
      alt={alt}
      title={stringAttr(node.attrs, 'title') || undefined}
      className={`${styles.image} ${imageHasBorder(node.attrs) ? '' : styles.noBorder} ${
        selected && editor.isEditable ? styles.imageSelected : ''
      }`}
    />
  );

  return (
    <NodeViewWrapper
      className={`${styles.figure} ${imageAlign(node.attrs) === 'center' ? styles.centered : ''}`}
    >
      {editor.isEditable ? (
        // Lets the image be dragged to another place in the text
        <div data-drag-handle="" className={styles.imageHolder}>
          {image}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsZoomed(true)}
          // COPY-AUDIT: claude-opus
          aria-label={`View full size${alt ? `: ${alt}` : ''}`}
          className={`${styles.imageHolder} ${styles.zoomBtn}`}
        >
          {image}
        </button>
      )}
      {imageShowsCaption(node.attrs) && alt && <p className={styles.caption}>{alt}</p>}
      {isZoomed && <ImageLightbox src={src} alt={alt} onClose={() => setIsZoomed(false)} />}
    </NodeViewWrapper>
  );
}
