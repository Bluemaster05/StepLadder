// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@/test/api';
import { StepSubmissionArea } from './StepSubmissionArea';
import type { StepDisplayItem, StepSubmissionState } from './types';

const submission: StepSubmissionState = {
  feedbacks: {},
  gradingTimelines: {},
  gradingClockOffsetMs: 0,
  richTextSubmissions: {},
  plainTextSubmissions: {},
  codeFiles: {},
  submittingStepId: null,
  onRichTextChange: vi.fn(),
  onPlainTextChange: vi.fn(),
  onFileSelect: vi.fn(),
  onSubmitRichText: vi.fn(),
  onSubmitPlainText: vi.fn(),
  onSubmitFile: vi.fn(),
};

const step = (fields: object) =>
  ok<StepDisplayItem>({
    id: 1,
    order: 1,
    points: 10,
    max_attempts: 3,
    isComplete: false,
    submissionType: { type: 'PlainText' },
    gradingType: { type: 'CHECKOFF' },
    ...fields,
  }).data;

const graded = step({
  submissionStatus: 'GRADED',
  grade: 4,
  attempts: [
    { id: 9, attemptNumber: 1, status: 'GRADED', gradingStatus: 'GRADED', submittedAt: '2026-01-01T00:00:00Z', grade: 4 },
  ],
});

const show = (item: StepDisplayItem, isClosed: boolean) =>
  render(<StepSubmissionArea step={item} submission={submission} isClosed={isClosed} onCompleteStep={vi.fn()} />);

afterEach(cleanup);

describe('StepSubmissionArea on a closed assignment', () => {
  it('replaces the re-attempt button with a disabled Closed one, and keeps the attempt', () => {
    show(graded, true);
    expect(screen.queryByRole('button', { name: 'Re-attempt step' })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Closed' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Show details for attempt 1' })).toBeTruthy();
  });

  it('offers another attempt while the assignment is open', () => {
    show(graded, false);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Re-attempt step' }).disabled).toBe(false);
  });

  it('hides the answer box on a step never submitted', () => {
    show(step({}), true);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /submit|checkoff/i })).toBeNull();
    expect(screen.getByText('Closed')).toBeTruthy();
  });

  it('does not let a read-only step be marked complete', () => {
    const readOnly = step({ submissionType: { type: 'None' }, gradingType: { type: 'NONE' } });
    show(readOnly, true);
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    show(readOnly, false);
    expect(screen.getByRole('button', { name: 'Mark complete and continue' })).toBeTruthy();
  });
});
