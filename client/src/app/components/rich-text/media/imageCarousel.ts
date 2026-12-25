import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { carouselShowsCaptions, listFromAttribute } from '../nodeAttrs';
import { ImageCarouselNodeView } from './ImageCarouselNodeView';

/** Images shown one at a time. Stored as `{ images: CarouselImage[], showCaptions }`. */
export const ImageCarousel = Node.create({
  name: 'imageCarousel',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      images: {
        default: [],
        parseHTML: (element) => listFromAttribute(element, 'data-images'),
        renderHTML: (attributes) => ({ 'data-images': JSON.stringify(attributes.images) }),
      },
      showCaptions: {
        default: true,
        parseHTML: (element) => !element.hasAttribute('data-no-captions'),
        renderHTML: (attributes) =>
          carouselShowsCaptions(attributes) ? {} : { 'data-no-captions': '' },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-image-carousel]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-image-carousel': '' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageCarouselNodeView);
  },
});
