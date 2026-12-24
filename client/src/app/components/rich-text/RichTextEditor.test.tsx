import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RichTextEditor } from './RichTextEditor';

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] };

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
});
