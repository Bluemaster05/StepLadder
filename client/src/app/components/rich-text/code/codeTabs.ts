import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { codeTabsOf, listFromAttribute, type CodeTab } from '../nodeAttrs';
import { CodeTabsNodeView } from './CodeTabsNodeView';

const NEW_CODE_TABS: CodeTab[] = [{ label: 'main.py', language: 'python', code: '' }];

/** Several code files in one block, shown as tabs. Stored as `{ tabs: CodeTab[] }`. */
export const CodeTabs = Node.create({
  name: 'codeTabs',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      tabs: {
        default: NEW_CODE_TABS,
        parseHTML: (element) => listFromAttribute(element, 'data-tabs'),
        renderHTML: (attributes) => ({ 'data-tabs': JSON.stringify(attributes.tabs) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-code-tabs]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-code-tabs': '' })];
  },

  renderText({ node }) {
    return codeTabsOf(node.attrs)
      .map((tab) => `${tab.label}\n${tab.code}`)
      .join('\n\n');
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeTabsNodeView);
  },
});
