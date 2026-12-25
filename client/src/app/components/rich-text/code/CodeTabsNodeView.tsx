'use client';

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { codeTabsOf } from '../nodeAttrs';
import { CodeTabsEditor } from './CodeTabsEditor';
import { CodeTabsView } from './CodeTabsView';
import styles from './code.module.css';

export function CodeTabsNodeView({
  node,
  editor,
  updateAttributes,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const tabs = codeTabsOf(node.attrs);
  return (
    <NodeViewWrapper
      contentEditable={false}
      className={`${styles.window} ${selected && editor.isEditable ? styles.windowSelected : ''}`}
    >
      {editor.isEditable ? (
        <CodeTabsEditor
          tabs={tabs}
          onChange={(next) => updateAttributes({ tabs: next })}
          onRemove={deleteNode}
        />
      ) : (
        <CodeTabsView tabs={tabs} />
      )}
    </NodeViewWrapper>
  );
}
