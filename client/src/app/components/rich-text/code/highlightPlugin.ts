import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { stringAttr } from '../nodeAttrs';
import { subscribe, tokensFor } from './highlighter';

const highlightKey = new PluginKey<DecorationSet>('codeHighlight');

/** Colors every code block with decorations, which never change the stored document. */
function decorate(doc: ProseMirrorNode, nodeName: string): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== nodeName) return true;
    let from = pos + 1;
    for (const line of tokensFor(node.textContent, stringAttr(node.attrs, 'language')) ?? []) {
      for (const token of line) {
        const to = from + token.content.length;
        if (token.color) {
          decorations.push(Decoration.inline(from, to, { style: `color:${token.color}` }));
        }
        from = to;
      }
      from += 1; // the newline between lines
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

export function codeHighlightPlugin(nodeName: string): Plugin<DecorationSet> {
  return new Plugin({
    key: highlightKey,
    state: {
      init: (_, { doc }) => decorate(doc, nodeName),
      apply: (tr, previous) =>
        tr.docChanged || tr.getMeta(highlightKey) ? decorate(tr.doc, nodeName) : previous,
    },
    props: {
      decorations: (state) => highlightKey.getState(state),
    },
    // Colors the code again once Shiki or a language has loaded
    view: (view) => ({
      destroy: subscribe(() => view.dispatch(view.state.tr.setMeta(highlightKey, true))),
    }),
  });
}
