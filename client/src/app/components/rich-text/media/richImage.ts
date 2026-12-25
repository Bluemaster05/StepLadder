import { Image } from '@tiptap/extension-image';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { imageAlign, imageHasBorder, imageShowsCaption } from '../nodeAttrs';
import { ImageNodeView } from './ImageNodeView';

/**
 * The stock image with an alignment, an optional caption (its alt text) and an optional border.
 * Images saved without these look as they always have: left-aligned, no caption, with a border.
 */
export const RichImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: 'left',
        parseHTML: (element) => imageAlign({ align: element.getAttribute('data-align') }),
        renderHTML: (attributes) => ({ 'data-align': imageAlign(attributes) }),
      },
      showCaption: {
        default: false,
        parseHTML: (element) => element.hasAttribute('data-caption'),
        renderHTML: (attributes) => (imageShowsCaption(attributes) ? { 'data-caption': '' } : {}),
      },
      border: {
        default: true,
        parseHTML: (element) => !element.hasAttribute('data-no-border'),
        renderHTML: (attributes) => (imageHasBorder(attributes) ? {} : { 'data-no-border': '' }),
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
});
