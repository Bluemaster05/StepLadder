import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { HighlightedCodeBlock } from './code/codeBlock';
import { CodeTabs } from './code/codeTabs';
import { ImageCarousel } from './media/imageCarousel';
import { RichImage } from './media/richImage';
import { Video } from './media/video';

/**
 * Every block the editor can write, shared with the viewer so it can read them all. Each custom
 * block has one node view, which shows its editing controls only when the editor is editable.
 * See docs/RichText.md for adding one.
 */
export function richTextExtensions({ openLinks }: { openLinks: boolean }) {
  return [
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3],
      },
      // Replaced by HighlightedCodeBlock
      codeBlock: false,
      link: {
        openOnClick: openLinks,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      },
    }),
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    RichImage.configure({
      inline: false,
      allowBase64: true,
    }),
    HighlightedCodeBlock,
    CodeTabs,
    ImageCarousel,
    Video,
  ];
}
