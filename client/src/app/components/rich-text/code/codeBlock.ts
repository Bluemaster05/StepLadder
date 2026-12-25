import CodeBlock from '@tiptap/extension-code-block';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CodeBlockNodeView } from './CodeBlockNodeView';
import { codeHighlightPlugin } from './highlightPlugin';
import { CODE_INDENT } from './languages';

/** The stock code block with syntax colors and, while editing, a language picker. */
export const HighlightedCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView);
  },

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), codeHighlightPlugin(this.name)];
  },
}).configure({ enableTabIndentation: true, tabSize: CODE_INDENT.length });
