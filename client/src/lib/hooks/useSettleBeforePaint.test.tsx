import { useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettleBeforePaint } from './useSettleBeforePaint';

function Settle() {
  useSettleBeforePaint('/page');
  return null;
}

function Page({ load }: { load: () => Promise<string> }) {
  const [text, setText] = useState('loading');
  useEffect(() => {
    void load().then(setText);
  }, [load]);
  return <p>{text}</p>;
}

/** A page that checks who may open it before it loads. */
function GuardedPage({ load }: { load: () => Promise<string> }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    void Promise.resolve(true).then(setAllowed);
  }, []);
  return allowed ? <Page load={load} /> : null;
}

/** Runs promises but no timers or tasks, so the browser couldn't have painted yet. */
async function beforePaint() {
  for (let tick = 0; tick < 500; tick++) await null;
}

describe('useSettleBeforePaint', () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    container = document.createElement('div');
    root = createRoot(container);
  });
  afterEach(() => {
    root.unmount();
    vi.unstubAllGlobals();
  });

  it.each([Page, GuardedPage])('shows an answer that is already here in the first frame (%o)', async (Content) => {
    const load = () => Promise.resolve('data');
    flushSync(() => root.render(<><Content load={load} /><Settle /></>));
    await beforePaint();
    expect(container.textContent).toBe('data');
  });

  it('does not wait for an answer that is still on its way', async () => {
    const load = () => new Promise<string>(() => undefined);
    flushSync(() => root.render(<><Page load={load} /><Settle /></>));
    await beforePaint();
    expect(container.textContent).toBe('loading');
  });
});
