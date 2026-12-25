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
  const link = editor.isActive('link');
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
    link,
    canBold: can.toggleBold(),
    canItalic: can.toggleItalic(),
    canUnderline: can.toggleUnderline(),
    canStrike: can.toggleStrike(),
    canCode: can.toggleCode(),
    canLink: link || can.setMark('link'),
    canUndo: can.undo(),
    canRedo: can.redo(),
  };
}

function getInlineFormatDisabledReason(
  editorDisabled: boolean,
  canApply: boolean,
  state: { code: boolean; codeBlock: boolean }
): string | undefined {
  if (editorDisabled || canApply) return undefined;
  if (state.codeBlock) return 'Unavailable inside a code block';
  if (state.code) return 'Cannot be combined with inline code';
  return 'Unavailable for the current selection';
}

interface ToolbarButtonProps {
  label: string;
  title: string;
  active?: boolean;
  disabled: boolean;
  disabledReason?: string;
  tooltipAlign?: 'left' | 'right';
  onClick: () => void;
  children: React.ReactNode;
}

/** Keeps editor focus on mouse click so toggling stored marks never triggers a blur/focus cycle. */
function preventEditorBlur(e: React.MouseEvent<HTMLButtonElement>) {
  e.preventDefault();
}

function ToolbarButton({
  label,
  title,
  active,
  disabled,
  disabledReason,
  tooltipAlign = 'left',
  onClick,
  children,
}: ToolbarButtonProps) {
  const buttonTitle = disabledReason ? `${title} — ${disabledReason}` : title;

  return (
    <span
      className={`${styles.toolbarBtnWrap} ${
        disabledReason ? styles.toolbarBtnWrapDisabled : ''
      }`}
    >
      <button
        type="button"
        className={`${styles.toolbarBtn} ${active ? styles.toolbarBtnActive : ''}`}
        onMouseDown={preventEditorBlur}
        onClick={onClick}
        disabled={disabled}
        title={buttonTitle}
        aria-label={label}
        aria-pressed={active}
      >
        {children}
      </button>
      {disabledReason && (
        <span
          role="tooltip"
          className={`${styles.disabledTooltip} ${
            tooltipAlign === 'right' ? styles.disabledTooltipRight : ''
          }`}
        >
          {disabledReason}
        </span>
      )}
    </span>
  );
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

  const boldDisabledReason = getInlineFormatDisabledReason(disabled, state.canBold, state);
  const italicDisabledReason = getInlineFormatDisabledReason(disabled, state.canItalic, state);
  const underlineDisabledReason = getInlineFormatDisabledReason(disabled, state.canUnderline, state);
  const strikeDisabledReason = getInlineFormatDisabledReason(disabled, state.canStrike, state);
  const codeDisabledReason = getInlineFormatDisabledReason(disabled, state.canCode, state);
  const linkDisabledReason = getInlineFormatDisabledReason(disabled, state.canLink, state);

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Formatting options">
      {/* Text Styles (Bold, Italic, Underline, Strike, Code) */}
      <div className={styles.toolbarGroup}>
        <ToolbarButton
          label="Bold"
          title="Bold (Ctrl+B)"
          active={state.bold}
          disabled={disabled || !state.canBold}
          disabledReason={boldDisabledReason}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <strong>B</strong>
        </ToolbarButton>

        <ToolbarButton
          label="Italic"
          title="Italic (Ctrl+I)"
          active={state.italic}
          disabled={disabled || !state.canItalic}
          disabledReason={italicDisabledReason}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <em>I</em>
        </ToolbarButton>

        <ToolbarButton
          label="Underline"
          title="Underline (Ctrl+U)"
          active={state.underline}
          disabled={disabled || !state.canUnderline}
          disabledReason={underlineDisabledReason}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <u>U</u>
        </ToolbarButton>

        <ToolbarButton
          label="Strikethrough"
          title="Strikethrough"
          active={state.strike}
          disabled={disabled || !state.canStrike}
          disabledReason={strikeDisabledReason}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <s>S</s>
        </ToolbarButton>

        <ToolbarButton
          label="Inline Code"
          title="Inline Code"
          active={state.code}
          disabled={disabled || !state.canCode}
          disabledReason={codeDisabledReason}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          &lt;/&gt;
        </ToolbarButton>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Headings (H1, H2, H3, Paragraph) */}
      <div className={styles.toolbarGroup}>
        <ToolbarButton
          label="Heading 1"
          title="Heading 1"
          active={state.h1}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          H1
        </ToolbarButton>

        <ToolbarButton
          label="Heading 2"
          title="Heading 2"
          active={state.h2}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </ToolbarButton>

        <ToolbarButton
          label="Heading 3"
          title="Heading 3"
          active={state.h3}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H3
        </ToolbarButton>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Lists (Bullet, Numbered, Task) */}
      <div className={styles.toolbarGroup}>
        <ToolbarButton
          label="Bulleted List"
          title="Bulleted List"
          active={state.bulletList}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <circle cx="4" cy="6" r="1.5" fill="currentColor" />
            <circle cx="4" cy="12" r="1.5" fill="currentColor" />
            <circle cx="4" cy="18" r="1.5" fill="currentColor" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Numbered List"
          title="Numbered List"
          active={state.orderedList}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="10" y1="6" x2="21" y2="6" />
            <line x1="10" y1="12" x2="21" y2="12" />
            <line x1="10" y1="18" x2="21" y2="18" />
            <path d="M4 6h1v4M4 10h2M3 14h3l-3 4h3" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Task Checklist"
          title="Task Checklist"
          active={state.taskList}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="3 11 6 14 11 7" />
            <rect x="2" y="4" width="10" height="14" rx="1" />
            <line x1="15" y1="9" x2="21" y2="9" />
            <line x1="15" y1="15" x2="21" y2="15" />
          </svg>
        </ToolbarButton>
      </div>

      <div className={styles.toolbarDivider} />

      {/* Blocks (Blockquote, Code Block, Horizontal Rule, Link) */}
      <div className={styles.toolbarGroup}>
        <ToolbarButton
          label="Blockquote"
          title="Blockquote"
          active={state.blockquote}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.75-2-2-2H4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2 0 4 1.2 6 3 8zm14 0c3 0 7-1 7-8V5c0-1.25-.75-2-2-2h-4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2 0 4 1.2 6 3 8z" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Code Block"
          title="Code Block"
          active={state.codeBlock}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
        </ToolbarButton>

        {/* COPY-AUDIT: claude-opus */}
        <ToolbarButton
          label="Code Tabs"
          title="Code Tabs"
          disabled={disabled}
          onClick={() => editor.chain().focus().insertContent({ type: 'codeTabs' }).run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2 8V4h7v4M9 4h7v4" />
            <rect x="2" y="8" width="20" height="13" rx="1" />
            <polyline points="9 12 7 14.5 9 17" />
            <polyline points="15 12 17 14.5 15 17" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Horizontal Rule"
          title="Horizontal Rule"
          disabled={disabled}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="2" y1="12" x2="22" y2="12" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Insert Link"
          title={state.link ? 'Remove Link' : 'Insert Link'}
          active={state.link}
          disabled={disabled || !state.canLink}
          disabledReason={linkDisabledReason}
          tooltipAlign="right"
          onClick={handleSetLink}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        </ToolbarButton>

        {/* Hidden File Input for Image Selection */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleImageUpload}
        />

        {/* Insert Image Button */}
        <ToolbarButton
          label="Insert Image"
          title="Insert Image (Upload or Paste)"
          disabled={disabled}
          onClick={handleInsertImage}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="1" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </ToolbarButton>

        {/* COPY-AUDIT: claude-opus */}
        <ToolbarButton
          label="Image Carousel"
          title="Image Carousel"
          disabled={disabled}
          onClick={() => editor.chain().focus().insertContent({ type: 'imageCarousel' }).run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="6" y="4" width="12" height="16" rx="1" />
            <path d="M2 7v10M22 7v10" />
          </svg>
        </ToolbarButton>

        {/* COPY-AUDIT: claude-opus */}
        <ToolbarButton
          label="Video"
          title="Video"
          disabled={disabled}
          onClick={() => editor.chain().focus().insertContent({ type: 'video' }).run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="M10 9l5 3-5 3z" fill="currentColor" />
          </svg>
        </ToolbarButton>
      </div>

      <div className={styles.toolbarDivider} />

      {/* History (Undo, Redo) */}
      <div className={styles.toolbarGroup}>
        <ToolbarButton
          label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={disabled || !state.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          label="Redo"
          title="Redo (Ctrl+Y)"
          disabled={disabled || !state.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 7v6h-6" />
            <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
          </svg>
        </ToolbarButton>
      </div>
    </div>
  );
}
