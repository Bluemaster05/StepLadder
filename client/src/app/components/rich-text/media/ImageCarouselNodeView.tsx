'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { carouselImagesOf, carouselShowsCaptions } from '../nodeAttrs';
import { ImageCarouselEditor } from './ImageCarouselEditor';
import { ImageCarouselView } from './ImageCarouselView';
import styles from './media.module.css';

export function ImageCarouselNodeView({
  node,
  editor,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const images = carouselImagesOf(node.attrs);
  const showCaptions = carouselShowsCaptions(node.attrs);

  if (!editor.isEditable) {
    return (
      <NodeViewWrapper contentEditable={false}>
        <ImageCarouselView images={images} showCaptions={showCaptions} />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper
      contentEditable={false}
      className={`${styles.panel} ${selected ? styles.panelSelected : ''}`}
    >
      <ImageCarouselEditor
        images={images}
        showCaptions={showCaptions}
        onImagesChange={(next) => updateAttributes({ images: next })}
        onShowCaptionsChange={(next) => updateAttributes({ showCaptions: next })}
        onRemove={deleteNode}
      />
    </NodeViewWrapper>
  );
}
