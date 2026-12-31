import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useHideFerpa } from './useHideFerpa';

describe('useHideFerpa', () => {
  beforeEach(() => localStorage.clear());

  it('shows data until it is turned on, and remembers the choice', () => {
    const { result, unmount } = renderHook(() => useHideFerpa());
    expect(result.current.isFerpaHidden).toBe(false);
    act(() => result.current.onToggleFerpa());
    expect(result.current.isFerpaHidden).toBe(true);
    unmount();

    const again = renderHook(() => useHideFerpa());
    expect(again.result.current.isFerpaHidden).toBe(true);
    act(() => again.result.current.onToggleFerpa());
    expect(again.result.current.isFerpaHidden).toBe(false);
  });
});
