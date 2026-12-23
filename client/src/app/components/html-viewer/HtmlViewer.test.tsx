import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HtmlViewer } from './HtmlViewer';

const frame = () => screen.getByTitle<HTMLIFrameElement>('HTML Page View');

/** jsdom doesn't lay anything out, so say how tall the page came out. */
function loadWithHeight(height: number) {
  const doc = frame().contentWindow?.document;
  if (!doc) throw new Error('The frame has no document');
  Object.defineProperty(doc.documentElement, 'scrollHeight', {
    value: height,
    configurable: true,
  });
  fireEvent.load(frame());
}

describe('HtmlViewer', () => {
  it('grows to fit its page, and measures again for a new one', () => {
    const { rerender } = render(<HtmlViewer html="<p>one</p>" />);
    // The style as set: jsdom can't parse clamp()
    const wrapper = () => frame().parentElement;
    const before = wrapper()?.getAttribute('style');
    loadWithHeight(500);
    const measured = wrapper()?.getAttribute('style');
    expect(measured).not.toBe(before);

    rerender(<HtmlViewer html="<p>two</p>" />);
    expect(wrapper()?.getAttribute('style')).toBe(before);
    loadWithHeight(500);
    expect(wrapper()?.getAttribute('style')).toBe(measured);
  });

  it('never lets the page run scripts', () => {
    render(<HtmlViewer html="<p>one</p>" />);
    expect(frame().getAttribute('sandbox')).not.toContain('allow-scripts');
  });

  it('says when there is nothing to show', () => {
    render(<HtmlViewer html="  " fallbackText="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeTruthy();
  });
});
