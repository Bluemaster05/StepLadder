'use client';

import React, { useEffect, useMemo } from 'react';
import {
  useEditor,
  EditorContent,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Image } from '@tiptap/extension-image';

import { EditorToolbar } from './EditorToolbar';
import styles from './rich-text.module.css';

export interface RichTextEditorProps {
  initialContent?: JSONContent | string | null;
  onChange?: (json: JSONContent, text: string) => void;
  placeholder?: string;
  minHeight?: string | number;
  maxHeight?: string | number;
  editable?: boolean;
  className?: string;
  disabled?: boolean;
}

function parseInitialContent(content?: JSONContent | string | null): JSONContent | string {
  if (!content) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }

  if (typeof content === 'object') {
    return content;
  }

  const trimmed = content.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && parsed.type === 'doc') {
        return parsed as JSONContent;
      }
    } catch {
      // Fall through to string if JSON parse fails
    }
  }

  return trimmed;
}

export function RichTextEditor({
  initialContent,
  onChange,
  placeholder = 'Write your response...',
  minHeight = '180px',
  maxHeight = '360px',
  editable = true,
  className = '',
  disabled = false,
}: RichTextEditorProps) {

  const parsedContent = useMemo(
    () => parseInitialContent(initialContent),
    [initialContent]
  );

  const editorRef = React.useRef<Editor | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Image.configure({
        inline: false,
        allowBase64: true,
      }),
    ],
    content: parsedContent,
    editable: editable && !disabled,
    immediatelyRender: false,
    editorProps: {
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;

        const files = Array.from(clipboard.files || []);
        const items = Array.from(clipboard.items || []);

        let imageFile: File | null = null;
        for (const file of files) {
          if (file.type.startsWith('image/')) {
            imageFile = file;
            break;
          }
        }
        if (!imageFile) {
          for (const item of items) {
            if (item.type.startsWith('image/')) {
              imageFile = item.getAsFile();
              if (imageFile) break;
            }
          }
        }

        if (imageFile) {
          event.preventDefault();
          const reader = new FileReader();
          reader.onload = (e) => {
            const src = e.target?.result;
            if (typeof src === 'string' && editorRef.current) {
              editorRef.current
                .chain()
                .focus()
                .insertContent({
                  type: 'image',
                  attrs: {
                    src,
                    alt: imageFile?.name || 'Pasted image',
                  },
                })
                .run();
            }
          };
          reader.readAsDataURL(imageFile);
          return true;
        }

        // Check for HTML containing <img src="..."> (when an image element is copied from Chrome)
        const html = clipboard.getData('text/html');
        if (html && html.includes('<img')) {
          const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (match && match[1]) {
            event.preventDefault();
            const src = match[1];
            editorRef.current
              ?.chain()
              .focus()
              .insertContent({
                type: 'image',
                attrs: {
                  src,
                  alt: 'Pasted image',
                },
              })
              .run();
            return true;
          }
        }

        return false;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files || []);
        const imageFile = files.find((file) => file.type.startsWith('image/'));
        if (imageFile) {
          event.preventDefault();
          const reader = new FileReader();
          reader.onload = (e) => {
            const src = e.target?.result;
            if (typeof src === 'string' && editorRef.current) {
              const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (coordinates) {
                editorRef.current.commands.setTextSelection(coordinates.pos);
              }
              editorRef.current
                .chain()
                .focus()
                .insertContent({
                  type: 'image',
                  attrs: {
                    src,
                    alt: imageFile.name || 'Dropped image',
                  },
                })
                .run();
            }
          };
          reader.readAsDataURL(imageFile);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const json = currentEditor.getJSON();
      const text = currentEditor.getText();
      onChange?.(json, text);
    },
  });

  // Lets the paste and drop handlers, which are created before the editor, reach it
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Sync editable property if changed
  useEffect(() => {
    if (editor) {
      // false: don't emit an update, or onChange reports an edit nobody made
      editor.setEditable(editable && !disabled, false);
    }
  }, [editor, editable, disabled]);

  return (
    <div
      className={`${styles.editorContainer} ${
        disabled ? styles.editorDisabled : ''
      } ${className}`}
    >
      {/* Editor Formatting Toolbar */}
      <EditorToolbar
        editor={editor}
        disabled={disabled || !editable}
      />

      {/* Editor Content Area */}
      <div
        className={styles.editorContentWrapper}
        style={{
          maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
        }}
        onClick={() => editor?.commands.focus()}
      >
        <div
          className={styles.editorProse}
          style={{ minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>


    </div>
  );
}
