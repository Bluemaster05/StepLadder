import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSONContent } from '@tiptap/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isRichTextEmpty } from '@/app/components/content-editor';
import { findLanguage, searchLanguages } from './code/languages';
import { RichTextEditor } from './RichTextEditor';
import { RichTextViewer } from './RichTextViewer';
import { useDraft } from './useDraft';

// jsdom has no layout, so it leaves these out
beforeAll(() => {
  Range.prototype.getClientRects ??= () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
});

const docOf = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

const twoFiles: JSONContent = {
  type: 'codeTabs',
  attrs: {
    tabs: [
      { label: 'main.py', language: 'python', code: 'import util' },
      { label: 'util.py', language: 'python', code: 'def add(a, b):\n    return a + b' },
    ],
  },
};

describe('code blocks', () => {
  it('colors the code for readers, without editing controls', async () => {
    const { container } = render(
      <RichTextViewer
        content={docOf({
          type: 'codeBlock',
          attrs: { language: 'python' },
          content: [{ type: 'text', text: 'def f():\n    return 1' }],
        })}
      />
    );
    await waitFor(
      () => expect(container.querySelector('pre span[style*="color"]')?.textContent).toBe('def'),
      { timeout: 10_000 }
    );
    expect(container.querySelector('pre')?.textContent).toBe('def f():\n    return 1');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('stores the picked language', async () => {
    const onChange = vi.fn();
    render(
      <RichTextEditor
        initialContent={docOf({ type: 'codeBlock', content: [{ type: 'text', text: 'x' }] })}
        onChange={onChange}
      />
    );
    const picker = await screen.findByRole('combobox');
    fireEvent.change(picker, { target: { value: 'py' } });
    fireEvent.keyDown(picker, { key: 'Enter' });
    await waitFor(() =>
      expect(onChange.mock.lastCall?.[0].content[0].attrs.language).toBe('python')
    );
  });
});

describe('code tabs', () => {
  it('shows one file at a time and moves with the arrow keys', async () => {
    render(<RichTextViewer content={docOf(twoFiles)} />);
    expect((await screen.findByRole('tabpanel')).textContent).toBe('import util');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'main.py' }), { key: 'ArrowRight' });

    expect(screen.getByRole('tabpanel').textContent).toBe('def add(a, b):\n    return a + b');
    expect(screen.getByRole('tab', { name: 'util.py' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByLabelText('File name')).toBeNull();
  });

  it('edits only the open file', async () => {
    const onChange = vi.fn();
    render(<RichTextEditor initialContent={docOf(twoFiles)} onChange={onChange} />);
    fireEvent.click(await screen.findByRole('button', { name: 'util.py' }));
    fireEvent.change(screen.getByDisplayValue(/def add/), { target: { value: 'pass' } });

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const { tabs } = onChange.mock.lastCall?.[0].content[0].attrs;
    expect(tabs.map((tab: { code: string }) => tab.code)).toEqual(['import util', 'pass']);
  });

  it('survives malformed attributes', async () => {
    render(
      <RichTextViewer
        content={docOf(
          { type: 'codeTabs', attrs: { tabs: [null, 'x', { label: 3, code: 'kept' }] } },
          { type: 'codeTabs', attrs: { tabs: 'nope' } },
          { type: 'imageCarousel', attrs: { images: [{ src: 'javascript:alert(1)' }] } },
          { type: 'video', attrs: { src: 'javascript:alert(1)' } }
        )}
      />
    );
    expect((await screen.findByRole('tabpanel')).textContent).toBe('kept');
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.querySelector('video, img')).toBeNull();
  });
});

describe('image carousel', () => {
  it('moves through the images and wraps around', async () => {
    const images = ['One', 'Two', 'Three'].map((alt) => ({ src: `https://x.test/${alt}.png`, alt }));
    render(<RichTextViewer content={docOf({ type: 'imageCarousel', attrs: { images } })} />);
    const carousel = await screen.findByRole('region');
    expect(carousel.textContent).toContain('1 / 3');
    fireEvent.keyDown(carousel, { key: 'ArrowLeft' });
    expect(carousel.textContent).toContain('3 / 3');
    fireEvent.keyDown(carousel, { key: 'ArrowRight' });
    expect(carousel.textContent).toContain('1 / 3');
  });
});

describe('useDraft', () => {
  function Box({ onReady }: { onReady: (set: (value: string) => void) => void }) {
    const [value, setValue] = useState('a');
    const [draft, setDraft] = useDraft(value, setValue);
    onReady(setValue);
    return <input value={draft} onChange={(event) => setDraft(event.target.value)} />;
  }

  it('keeps what is typed, and follows changes made elsewhere', async () => {
    let setOutside: (value: string) => void = () => {};
    render(<Box onReady={(set) => (setOutside = set)} />);
    const input = screen.getByRole<HTMLInputElement>('textbox');
    await userEvent.type(input, 'bc');
    expect(input.value).toBe('abc');
    setOutside('a');
    await waitFor(() => expect(input.value).toBe('a'));
  });
});

describe('languages', () => {
  it('finds a language by alias and ranks common ones first', () => {
    expect(findLanguage('bash')?.id).toBe('shellscript');
    expect(findLanguage('')?.id).toBe('text');
    expect(searchLanguages('java')[0].id).toBe('java');
    expect(searchLanguages('c#')[0].id).toBe('csharp');
    expect(searchLanguages('no such language')).toEqual([]);
  });
});

describe('isRichTextEmpty', () => {
  it('counts the new blocks only once they are filled in', () => {
    const emptyTabs = { type: 'codeTabs', attrs: { tabs: [{ label: 'a', code: ' ' }] } };
    expect(isRichTextEmpty(docOf(emptyTabs))).toBe(true);
    expect(isRichTextEmpty(docOf({ type: 'imageCarousel', attrs: { images: [] } }))).toBe(true);
    expect(isRichTextEmpty(docOf({ type: 'video', attrs: { src: '' } }))).toBe(true);
    expect(isRichTextEmpty(docOf(twoFiles))).toBe(false);
  });
});
