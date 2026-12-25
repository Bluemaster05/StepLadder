import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codeColors } from './codeColors';
import { MAX_COLORED_LENGTH, type ColorRequest } from './types';

/** Stands in for the worker; it only answers when the test makes it. */
class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  requests: ColorRequest[] = [];
  terminate = vi.fn();
  constructor() {
    super();
    FakeWorker.all.push(this);
  }
  postMessage(request: ColorRequest) {
    this.requests.push(request);
  }
  answer(request: ColorRequest) {
    const lines = [[{ content: request.code, color: 'red' }]];
    this.dispatchEvent(new MessageEvent('message', { data: { id: request.id, lines } }));
  }
}

describe('codeColors', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up on a file that takes too long, and still colors the next one', async () => {
    const stuck = codeColors('slow', 'a.js');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await stuck).toBeNull();
    const [first] = FakeWorker.all;
    expect(first.terminate).toHaveBeenCalled();

    const next = codeColors('fine', 'b.js');
    const second = FakeWorker.all[1];
    second.answer(second.requests[0]);
    expect(await next).toEqual([[{ content: 'fine', color: 'red' }]]);
  });

  it('leaves long files plain', async () => {
    const started = FakeWorker.all.length;
    expect(await codeColors('x'.repeat(MAX_COLORED_LENGTH + 1), 'a.js')).toBeNull();
    expect(FakeWorker.all).toHaveLength(started);
  });
});
