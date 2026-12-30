import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepDisplayItem } from '@/app/components/assignment/types';
import { useStepSubmissions } from './useStepSubmissions';

const api = vi.hoisted(() => ({ getStepProgress: vi.fn(), getSteps: vi.fn() }));
vi.mock('@/lib/api/steps.api', () => api);
vi.mock('@/lib/api/submissions.api', () => ({ createSubmission: vi.fn() }));

const cooldownEndsAt = '2099-01-01T00:00:00.000Z';
const entry = (stepId: number, isUnlocked: boolean) => ({
  stepId,
  isUnlocked,
  isComplete: false,
  attempts: [],
  cooldownEndsAt: stepId === 1 ? cooldownEndsAt : null,
});

function render(onUnlocked = vi.fn()) {
  const initial = [
    { id: 1, isUnlocked: true, step_html: 'one', cooldownEndsAt },
    { id: 2, isUnlocked: false, step_html: null },
  ] as unknown as StepDisplayItem[];
  const assignment = { stepProgressionMode: 'SEQUENTIAL' } as AssignmentResponseDto;
  return renderHook(() => {
    const [steps, setSteps] = useState(initial);
    useStepSubmissions(3, assignment, steps, setSteps, onUnlocked);
    return steps;
  });
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));

describe('useStepSubmissions refreshing progress', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks once per poll while a step cools down, not again after each answer', async () => {
    api.getStepProgress.mockImplementation(async () => ({
      success: true,
      data: { steps: [entry(1, true), entry(2, false)] },
    }));
    render();
    await settle();
    expect(api.getStepProgress).toHaveBeenCalledTimes(1);
    expect(api.getSteps).not.toHaveBeenCalled();
  });

  it('loads the instructions of a step that opens', async () => {
    api.getStepProgress.mockResolvedValue({ success: true, data: { steps: [entry(1, true), entry(2, true)] } });
    api.getSteps.mockResolvedValue({ success: true, data: [{ id: 2, step_html: 'two' }] });
    const onUnlocked = vi.fn();
    const { result } = render(onUnlocked);
    await settle();
    expect(result.current[1]).toMatchObject({ isUnlocked: true, step_html: 'two' });
    expect(onUnlocked).toHaveBeenCalledTimes(1);
  });

  it('keeps it locked when they cannot be loaded', async () => {
    api.getStepProgress.mockResolvedValue({ success: true, data: { steps: [entry(1, true), entry(2, true)] } });
    api.getSteps.mockResolvedValue({ success: false, error: { message: 'Server is down', code: '500' } });
    const { result } = render();
    await settle();
    expect(result.current[1].isUnlocked).toBe(false);
  });
});
