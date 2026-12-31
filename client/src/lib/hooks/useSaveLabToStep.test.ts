// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as labs from '@/lib/api/labs.api';
import type { LabDto } from '@/lib/api/labs.api';
import { ok } from '@/test/api';
import { useSaveLabToStep } from './useSaveLabToStep';

vi.mock('@/lib/api/labs.api');

const lab = (fields: object) => ok<LabDto>({ id: 1, name: 'Lab', hasGrader: true, totalPoints: 10, ...fields }).data;
const passed = { isCurrent: true, passed: true, needsConfirmation: false };

/** The dialog, opened on a step in the given state. */
async function openOn(graderState: string, labFields: object) {
  vi.mocked(labs.getLabStepTargets).mockResolvedValue(
    ok({
      configs: [{ id: 3, name: 'Config', isLabSource: true, differences: [], canEdit: true }],
      courses: [{ id: 1, title: 'Course' }],
      suggested: { courseId: 1, assignmentId: 1 },
    })
  );
  vi.mocked(labs.getLabTargetAssignments).mockResolvedValue(ok([{ id: 1, title: 'Assignment' }]));
  vi.mocked(labs.getLabTargetSteps).mockResolvedValue(ok([{ id: 5, title: 'Step', graderState }]));
  vi.mocked(labs.saveLabToStep).mockResolvedValue(ok({ stepId: 5 }));
  const value = lab(labFields);
  const { result } = renderHook(() => useSaveLabToStep(value, () => undefined));
  await act(() => result.current.open());
  await waitFor(() => expect(result.current.step?.id).toBe(5));
  return result;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('one container when saving a lab to a step', () => {
  it.each([
    ['the lab uses one container', 'NOT_CHECKED', { singleContainer: true }, true],
    ['the lab uses two', 'NOT_CHECKED', { singleContainer: false }, false],
    ['the step already uses one', 'SINGLE_CONTAINER', { singleContainer: false }, true],
    ['the step uses one but this grader passed the check', 'SINGLE_CONTAINER', { graderCheck: passed }, false],
  ])('starts from what is in use: %s', async (_name, state, labFields, expected) => {
    const result = await openOn(state, labFields);
    expect(result.current.singleContainer).toBe(expected);
  });

  it("sends the teacher's own choice over the lab's", async () => {
    const result = await openOn('NOT_CHECKED', { singleContainer: true });
    act(() => result.current.onSingleContainerChange(false));
    await act(async () => result.current.onSubmit());
    expect(labs.saveLabToStep).toHaveBeenCalledWith(1, expect.objectContaining({ singleContainer: false }));
  });
});
