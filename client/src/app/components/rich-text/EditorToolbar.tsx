'use client';

import React from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import styles from './rich-text.module.css';

export interface EditorToolbarProps {
  editor: Editor | null;
  disabled?: boolean;
}

/** What the toolbar shows about the selection. Read through useEditorState, since the editor
 *  object stays the same as its content changes and React wouldn't draw the toolbar again. */
function toolbarState({ editor }: { editor: Editor }) {
  const can = editor.can();
  return {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    h1: editor.isActive('heading', { level: 1 }),
    h2: editor.isActive('heading', { level: 2 }),
    h3: editor.isActive('heading', { level: 3 }),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    blockquote: editor.isActive('blockquote'),
    codeBlock: editor.isActive('codeBlock'),
    link: editor.isActive('link'),
    canBold: can.toggleBold(),
    canItalic: can.toggleItalic(),
    canUnderline: can.toggleUnderline(),
    canStrike: can.toggleStrike(),
    canCode: can.toggleCode(),
    canUndo: can.undo(),
    canRedo: can.redo(),
  };
}

/** The formatting buttons. Nothing until the editor is ready. */
export function EditorToolbar({ editor, disabled = false }: EditorToolbarProps) {
  return editor ? <ReadyToolbar editor={editor} disabled={disabled} /> : null;
}

function ReadyToolbar({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const state = useEditorState({ editor, selector: toolbarState });

  const handleSetLink = () => {
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run();
      return;
    }

    const previousUrl = editor.getAttributes('link').href || '';
    const url = window.prompt('Enter URL:', previousUrl);

    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }

    const validUrl = /^(https?:\/\/|mailto:)/i.test(url) ? url : `https://${url}`;
    if (editor.state.selection.empty && !editor.isActive('link')) {
      // Nothing to turn into a link, so insert the address as its own text
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: url.trim(),
          marks: [{ type: 'link', attrs: { href: validUrl } }],
        })
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: validUrl })
      .run();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const src = event.target?.result;
        if (typeof src === 'string') {
          editor
            .chain()
            .focus()
            .insertContent({
              type: 'image',
              attrs: {
                src,
                alt: file.name || 'Uploaded image',
              },
            })
            .run();
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleInsertImage = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Formatting options">
      {/* Text Styles (Bold, Italic, Underline, Strike, Code) */}
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.bold ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleBold().run()}
          disabled={disabled || !state.canBold}
          title="Bold (Ctrl+B)"
          aria-label="Bold"
        >
          <strong>B</strong>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.italic ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          disabled={disabled || !state.canItalic}
          title="Italic (Ctrl+I)"
          aria-label="Italic"
        >
          <em>I</em>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.underline ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          disabled={disabled || !state.canUnderline}
          title="Underline (Ctrl+U)"
          aria-label="Underline"
        >
          <u>U</u>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.strike ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          disabled={disabled || !state.canStrike}
          title="Strikethrough"
          aria-label="Strikethrough"
        >
          <s>S</s>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.code ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleCode().run()}
          disabled={disabled || !state.canCode}
          title="Inline Code"
          aria-label="Inline Code"
        >
          &lt;/&gt;
        </button>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Headings (H1, H2, H3, Paragraph) */}
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.h1 ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          disabled={disabled}
          title="Heading 1"
          aria-label="Heading 1"
        >
          H1
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.h2 ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          disabled={disabled}
          title="Heading 2"
          aria-label="Heading 2"
        >
          H2
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.h3 ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          disabled={disabled}
          title="Heading 3"
          aria-label="Heading 3"
        >
          H3
        </button>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Lists (Bullet, Numbered, Task) */}
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.bulletList ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          disabled={disabled}
          title="Bulleted List"
          aria-label="Bulleted List"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <circle cx="4" cy="6" r="1.5" fill="currentColor" />
            <circle cx="4" cy="12" r="1.5" fill="currentColor" />
            <circle cx="4" cy="18" r="1.5" fill="currentColor" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.orderedList ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          disabled={disabled}
          title="Numbered List"
          aria-label="Numbered List"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="10" y1="6" x2="21" y2="6" />
            <line x1="10" y1="12" x2="21" y2="12" />
            <line x1="10" y1="18" x2="21" y2="18" />
            <path d="M4 6h1v4M4 10h2M3 14h3l-3 4h3" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.taskList ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          disabled={disabled}
          title="Task Checklist"
          aria-label="Task Checklist"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="3 11 6 14 11 7" />
            <rect x="2" y="4" width="10" height="14" rx="1" />
            <line x1="15" y1="9" x2="21" y2="9" />
            <line x1="15" y1="15" x2="21" y2="15" />
          </svg>
        </button>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Blocks (Blockquote, Code Block, Horizontal Rule, Link) */}
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.blockquote ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          disabled={disabled}
          title="Blockquote"
          aria-label="Blockquote"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.75-2-2-2H4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2 0 4 1.2 6 3 8zm14 0c3 0 7-1 7-8V5c0-1.25-.75-2-2-2h-4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2 0 4 1.2 6 3 8z" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.codeBlock ? styles.toolbarBtnActive : ''
          }`}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          disabled={disabled}
          title="Code Block"
          aria-label="Code Block"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
        </button>

        <button
          type="button"
          className={styles.toolbarBtn}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          disabled={disabled}
          title="Horizontal Rule"
          aria-label="Horizontal Rule"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="2" y1="12" x2="22" y2="12" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarBtn} ${
            state.link ? styles.toolbarBtnActive : ''
          }`}
          onClick={handleSetLink}
          disabled={disabled}
          title={state.link ? 'Remove Link' : 'Insert Link'}
          aria-label="Insert Link"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        </button>

        {/* Hidden File Input for Image Selection */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleImageUpload}
        />

        {/* Insert Image Button */}
        <button
          type="button"
          className={styles.toolbarBtn}
          onClick={handleInsertImage}
          disabled={disabled}
          title="Insert Image (Upload or Paste)"
          aria-label="Insert Image"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="1" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </button>
      </div>

      <div className={styles.toolbarDivider} />

      {/* History (Undo, Redo) */}
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={styles.toolbarBtn}
          onClick={() => editor.chain().focus().undo().run()}
          disabled={disabled || !state.canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
          </svg>
        </button>

        <button
          type="button"
          className={styles.toolbarBtn}
          onClick={() => editor.chain().focus().redo().run()}
          disabled={disabled || !state.canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 7v6h-6" />
            <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
          </svg>
        </button>
      </div>

    </div>
  );
}
