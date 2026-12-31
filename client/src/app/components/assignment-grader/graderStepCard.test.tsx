import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { GraderQueueItemDto, GraderQueueStudentStepDto } from '@/lib/api/grader-queue.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { GraderStepCard, type GraderStepCardProps } from './GraderStepCard';
import type { GraderActions, GraderDetail, GraderStudentPage } from './types';

const attempt = (id: number, grade: number | null, content: string) =>
  ({
    id,
    grade,
    content,
    status: grade === null ? 'AWAITING_REVIEW' : 'GRADED',
    createdAt: '2026-11-01T00:00:00.000Z',
  }) as SubmissionResponseDto;

const item = {
  solutionId: 5,
  stepId: 20,
  stepOrder: 1,
  stepTitle: 'Reflection',
  stepPoints: 10,
  gradingType: 'CHECKOFF',
  studentName: 'Ada Adams',
  isStaffSubmission: false,
  attemptCount: 2,
  gradeOverride: null,
  extraAttempts: null,
  latest: attempt(99, null, ''),
} as unknown as GraderQueueItemDto;
const step = { stepId: 20, stepOrder: 1, stepTitle: 'Reflection', stepPoints: 10, item } as GraderQueueStudentStepDto;
const detail: GraderDetail = {
  step: { id: 20, points: 10, max_attempts: 3, gradePolicy: 'HIGHEST' } as StepResponseDto,
  attempts: [attempt(99, null, 'second answer'), attempt(98, 4, 'first answer')],
};

function setup(props: Partial<GraderStepCardProps> = {}, page: Partial<GraderStudentPage> = {}) {
  const actions = {
    gradeDrafts: { 99: { grade: '7', feedback: '' } },
    savingSubIds: new Set<number>(),
    saveErrors: {},
    gradingTimelines: {},
    gradingClockOffsetMs: 0,
    regradingSubIds: new Set<number>(),
    regradeErrors: {},
    onDraftChange: vi.fn(),
    onSaveGrade: vi.fn(),
    onRegrade: vi.fn(),
    onOverrideGrade: vi.fn(async () => null),
    onOverrideAttempts: vi.fn(async () => null),
  } satisfies GraderActions;
  const student = {
    expandedStepIds: new Set([20]),
    onToggleStep: vi.fn(),
    details: { 5: detail },
    detailErrors: {},
    onLoadDetail: vi.fn(),
    advancesOnSave: false,
    actions,
    ...page,
  } as unknown as GraderStudentPage;
  render(<GraderStepCard step={step} student={student} canOverride readOnly={false} {...props} />);
  return { student, actions };
}

const header = () => screen.getByRole('button', { name: /Reflection.*points/ });
const menuButton = () => screen.queryByRole('button', { name: /^Options/ });

describe('GraderStepCard', () => {
  beforeAll(() => {
    // jsdom has no layout
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  it('opens and closes from its header', () => {
    const { student } = setup();
    expect(header().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(header());
    expect(student.onToggleStep).toHaveBeenCalledWith(20);
  });

  it('cannot be opened when nothing was handed in', () => {
    setup({ step: { ...step, item: null } });
    expect(screen.getByText('Reflection')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('saves the grade typed under the work', () => {
    const { actions } = setup();
    expect(screen.getByText('second answer')).toBeTruthy();
    fireEvent.submit(screen.getByRole('spinbutton'));
    expect(actions.onSaveGrade).toHaveBeenCalledWith(item);
  });

  it('has no grade form for an older attempt', () => {
    setup();
    fireEvent.focus(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: /Attempt 1/ }));
    expect(screen.getByText('first answer')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });

  it('is read-only in an archived course', () => {
    setup({ readOnly: true, canOverride: false });
    expect(screen.getByText('second answer')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(menuButton()).toBeNull();
  });

  it("changes the step's grade and attempts from its menu, without closing the card", () => {
    const { student, actions } = setup();
    fireEvent.click(menuButton() as HTMLElement);
    expect(student.onLoadDetail).toHaveBeenCalledWith(5);
    const menu = within(screen.getByRole('dialog'));
    fireEvent.click(menu.getByRole('button', { name: 'Override grade' }));
    const input = menu.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.submit(input);
    expect(actions.onOverrideGrade).toHaveBeenCalledWith(item, 9);
    expect(menu.getByRole('button', { name: /extra attempts/i })).toBeTruthy();
    expect(student.onToggleStep).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('has no menu for people who cannot override', () => {
    setup({ canOverride: false });
    expect(menuButton()).toBeNull();
  });
});
