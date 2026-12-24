import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { EditorToolbar } from './EditorToolbar';
import { RichTextEditor } from './RichTextEditor';

// ProseMirror's scrollToSelection calls Range.getClientRects, which jsdom omits.
beforeAll(() => {
  const emptyRectList = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  }) as unknown as DOMRectList;

  if (!Range.prototype.getClientRects) {
    Range.prototype.getClientRects = emptyRectList;
  }
  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  }
});

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] };

function Harness({
  content,
  onReady,
}: {
  content: JSONContent;
  onReady: (editor: Editor) => void;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
    ],
    content,
    immediatelyRender: false,
    onCreate: ({ editor: created }) => onReady(created),
  });

  return (
    <div>
      <EditorToolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

describe('RichTextEditor', () => {
  it('does not report an edit just from opening', async () => {
    const onChange = vi.fn();
    render(<RichTextEditor initialContent={doc} onChange={onChange} />);
    await screen.findByRole('toolbar');
    expect(onChange).not.toHaveBeenCalled();
  });

  // Fails when two copies of a prosemirror package are installed (see yarn dedupe)
  it('makes lists, and the toolbar follows what was done', async () => {
    const onChange = vi.fn();
    render(<RichTextEditor initialContent={doc} onChange={onChange} />);
    const undo = await screen.findByRole<HTMLButtonElement>('button', { name: 'Undo' });
    const list = screen.getByRole('button', { name: 'Bulleted List' });
    const plain = list.className;
    expect(undo.disabled).toBe(true);

    fireEvent.click(list);

    await waitFor(() => expect(undo.disabled).toBe(false));
    expect(onChange.mock.lastCall?.[0].content[0].type).toBe('bulletList');
    expect(list.className).not.toBe(plain);
  });

  it('explains why other inline formats are disabled when inline code is active', async () => {
    let editor: Editor | null = null;
    render(<Harness content={doc} onReady={(e) => { editor = e; }} />);
    await waitFor(() => expect(editor).not.toBeNull());

    const bold = await screen.findByRole<HTMLButtonElement>('button', { name: 'Bold' });
    const italic = screen.getByRole<HTMLButtonElement>('button', { name: 'Italic' });
    const underline = screen.getByRole<HTMLButtonElement>('button', { name: 'Underline' });
    const strike = screen.getByRole<HTMLButtonElement>('button', { name: 'Strikethrough' });
    const link = screen.getByRole<HTMLButtonElement>('button', { name: 'Insert Link' });
    const code = screen.getByRole<HTMLButtonElement>('button', { name: 'Inline Code' });

    act(() => {
      editor!.commands.setTextSelection({ from: 1, to: 3 });
    });
    fireEvent.click(code);

    await waitFor(() => expect(bold.disabled).toBe(true));
    expect(code.disabled).toBe(false);
    expect(code.getAttribute('aria-pressed')).toBe('true');

    for (const button of [bold, italic, underline, strike, link]) {
      expect(button.disabled).toBe(true);
      expect(button.title).toMatch(/cannot be combined with inline code/i);
      const tooltip = button.parentElement?.querySelector('[role="tooltip"]');
      expect(tooltip?.textContent).toBe('Cannot be combined with inline code');
    }

    fireEvent.click(code);

    await waitFor(() => expect(bold.disabled).toBe(false));
    expect(bold.title).toBe('Bold (Ctrl+B)');
    expect(screen.queryAllByRole('tooltip')).toHaveLength(0);
  });

  it('explains why inline formats are disabled inside a code block', async () => {
    let editor: Editor | null = null;
    render(<Harness content={doc} onReady={(e) => { editor = e; }} />);
    await waitFor(() => expect(editor).not.toBeNull());

    const codeBlock = await screen.findByRole<HTMLButtonElement>('button', { name: 'Code Block' });
    fireEvent.click(codeBlock);

    const bold = screen.getByRole<HTMLButtonElement>('button', { name: 'Bold' });
    const code = screen.getByRole<HTMLButtonElement>('button', { name: 'Inline Code' });
    const link = screen.getByRole<HTMLButtonElement>('button', { name: 'Insert Link' });

    await waitFor(() => expect(bold.disabled).toBe(true));
    for (const button of [bold, code, link]) {
      expect(button.disabled).toBe(true);
      expect(button.title).toMatch(/unavailable inside a code block/i);
      const tooltip = button.parentElement?.querySelector('[role="tooltip"]');
      expect(tooltip?.textContent).toBe('Unavailable inside a code block');
    }
  });

  it('lets the user deselect inline code after collapsing the cursor at the end of formatted text', async () => {
    let editor: Editor | null = null;
    render(<Harness content={doc} onReady={(e) => { editor = e; }} />);
    await waitFor(() => expect(editor).not.toBeNull());

    const code = await screen.findByRole<HTMLButtonElement>('button', { name: 'Inline Code' });
    const bold = screen.getByRole<HTMLButtonElement>('button', { name: 'Bold' });

    // Format "Hi" as inline code, then collapse the cursor at the end of "Hi"
    act(() => {
      editor!.commands.setTextSelection({ from: 1, to: 3 });
    });
    fireEvent.click(code);
    act(() => {
      editor!.commands.setTextSelection(3);
    });

    await waitFor(() => expect(code.getAttribute('aria-pressed')).toBe('true'));
    expect(bold.disabled).toBe(true);

    // Clicking the toolbar button must keep editor focus and turn off inline code mode
    const mouseDownNotPrevented = fireEvent.mouseDown(code);
    expect(mouseDownNotPrevented).toBe(false);
    fireEvent.click(code);

    await waitFor(() => expect(code.getAttribute('aria-pressed')).toBe('false'));
    expect(bold.disabled).toBe(false);

    // Typing afterward inserts plain text outside the inline code mark
    act(() => {
      editor!.view.dispatch(editor!.state.tr.insertText(' plain'));
    });

    const paragraph = editor!.getJSON().content?.[0];
    expect(paragraph?.content).toEqual([
      { type: 'text', text: 'Hi', marks: [{ type: 'code' }] },
      { type: 'text', text: ' plain' },
    ]);
  });

  it('updates and deselects other inline formats when moving out of a formatted region', async () => {
    let editor: Editor | null = null;
    const multiWord = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi there' }] }],
    };
    render(<Harness content={multiWord} onReady={(e) => { editor = e; }} />);
    await waitFor(() => expect(editor).not.toBeNull());

    const bold = await screen.findByRole<HTMLButtonElement>('button', { name: 'Bold' });

    // Format "Hi" as bold, then click at the trailing edge of "Hi"
    act(() => {
      editor!.commands.setTextSelection({ from: 1, to: 3 });
    });
    fireEvent.click(bold);
    act(() => {
      editor!.commands.setTextSelection(3);
    });

    await waitFor(() => expect(bold.getAttribute('aria-pressed')).toBe('true'));

    // Deselect bold at the collapsed cursor without making a new selection
    fireEvent.click(bold);
    await waitFor(() => expect(bold.getAttribute('aria-pressed')).toBe('false'));

    act(() => {
      editor!.view.dispatch(editor!.state.tr.insertText('!'));
    });

    const paragraph = editor!.getJSON().content?.[0];
    expect(paragraph?.content).toEqual([
      { type: 'text', text: 'Hi', marks: [{ type: 'bold' }] },
      { type: 'text', text: '! there' },
    ]);

    // Clicking into unformatted text away from the bold region keeps Bold inactive and toggleable
    act(() => {
      editor!.commands.setTextSelection(8);
    });
    await waitFor(() => expect(bold.getAttribute('aria-pressed')).toBe('false'));
    fireEvent.click(bold);
    await waitFor(() => expect(bold.getAttribute('aria-pressed')).toBe('true'));
    fireEvent.click(bold);
    await waitFor(() => expect(bold.getAttribute('aria-pressed')).toBe('false'));
  });
});
