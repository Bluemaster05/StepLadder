'use client';

import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { stringAttr } from '../nodeAttrs';
import { LanguagePicker } from './LanguagePicker';
import styles from './code.module.css';

/** A code block: just the code when reading, with a language picker above it when editing. */
export function CodeBlockNodeView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper className={styles.window}>
      {editor.isEditable && (
        <div contentEditable={false} className={styles.languageBar}>
          <LanguagePicker
            value={stringAttr(node.attrs, 'language')}
            onChange={(language) => updateAttributes({ language })}
          />
        </div>
      )}
      <pre className={styles.code} spellCheck={false}>
        <NodeViewContent<'code'> as="code" style={{ whiteSpace: 'pre' }} />
      </pre>
    </NodeViewWrapper>
  );
}
