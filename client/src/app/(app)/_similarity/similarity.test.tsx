// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { getAssignmentById } from '@/lib/api/assignments.api';
import {
  compareSubmissionFiles,
  compareSubmissions,
  flagSimilarity,
  getSimilaritySummary,
  getSolutionSimilarity,
  listSimilarityGroups,
  listSimilarityStudents,
  requestSimilarityScan,
  setSimilarityFlagStatus,
  setSimilarityGroupStatus,
} from '@/lib/api/similarity.api';
import { dismissAllNotifications, getNotifications } from '@/lib/notifications';
import { failed, ok } from '@/test/api';
import { AssignmentSimilarityContainer } from './AssignmentSimilarityContainer';
import { taGraderSimilarity } from './GraderSimilarityContainer';

vi.mock('next/navigation', () => ({
  useParams: () => ({ courseId: '3', assignmentId: '7' }),
}));
vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/similarity.api');

const member = (id: number, name: string, topScore: number | null = 92) => ({
  solutionId: id,
  submissionId: id * 10,
  studentId: id * 100,
  studentName: name,
  studentEmail: `${name.toLowerCase()}@example.com`,
  submittedAt: `2026-12-0${id}T10:00:00.000Z`,
  grade: null,
  topScore,
});
const ring = {
  stepId: 5,
  stepOrder: 1,
  stepTitle: 'Routes',
  groupKey: 1,
  status: 'OPEN',
  matchType: 'CODE_SIMILARITY',
  topScore: 92,
  members: [member(1, 'Ada'), member(2, 'Ben'), member(3, 'Cleo')],
  topPair: { flagId: 11, submissionAId: 10, submissionBId: 20 },
  staffFlags: [],
  reviewedByName: null,
  reviewedAt: null,
};
const summary = (canResolve: boolean, scan: object = {}) => ({
  openCount: 1,
  canResolve,
  isArchived: false,
  steps: [
    {
      stepId: 5,
      stepOrder: 1,
      stepTitle: 'Routes',
      isChecked: true,
      openCount: 1,
      scan: {
        scannedAt: '2026-12-10T10:00:00.000Z',
        studentCount: 30,
        partialCount: 0,
        mostlySharedCount: 0,
        boilerplatePercent: 30,
        appliedThreshold: 70,
        warning: null,
        ...scan,
      },
    },
  ],
});
const page = (items: object[]) => ok<never>({ items, page: 1, pageSize: 20, total: items.length, totalPages: 1 });
const comparison = {
  a: member(1, 'Ada'),
  b: member(2, 'Ben'),
  score: 92,
  overlap: 80,
  hasText: true,
  isPartial: false,
  files: [{ fileA: 'a.js', fileB: 'b.js', score: 92, matchedTokens: 300, isIdentical: false }],
  flag: { flagId: 11, status: 'OPEN', note: null },
  canResolve: true,
};
const file = {
  a: { path: 'a.js', text: 'let x;', ranges: [{ start: 1, end: 1, block: 0, isCommon: false }] },
  b: { path: 'b.js', text: 'let y;', ranges: [{ start: 1, end: 1, block: 0, isCommon: false }] },
};

beforeEach(() => {
  // jsdom has neither
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollTo = vi.fn();
  vi.mocked(getAssignmentById).mockResolvedValue(ok({ id: 7, title: 'Todo API' }));
  vi.mocked(getSimilaritySummary).mockResolvedValue(ok(summary(true)));
  vi.mocked(listSimilarityGroups).mockResolvedValue(page([ring]));
  vi.mocked(compareSubmissions).mockResolvedValue(ok(comparison));
  vi.mocked(compareSubmissionFiles).mockResolvedValue(ok(file));
});
afterEach(() => {
  cleanup();
  dismissAllNotifications();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Similarity page', () => {
  it('shows a group once, and dismisses one student or all of it', async () => {
    const user = userEvent.setup();
    vi.mocked(setSimilarityGroupStatus).mockResolvedValue(ok(true));
    render(<AssignmentSimilarityContainer role="teacher" />);

    expect(await screen.findByText('3 similar submissions')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Dismiss Cleo' }));
    expect(setSimilarityGroupStatus).toHaveBeenLastCalledWith(5, 1, {
      from: 'OPEN',
      status: 'DISMISSED',
      solutionId: 3,
    });
    await waitFor(() => expect(listSimilarityGroups).toHaveBeenCalledTimes(2));

    await user.click(screen.getByRole('button', { name: 'Confirm all' }));
    expect(setSimilarityGroupStatus).toHaveBeenLastCalledWith(5, 1, {
      from: 'OPEN',
      status: 'CONFIRMED',
      solutionId: undefined,
    });
  });

  it('offers no review to a TA who may not', async () => {
    vi.mocked(getSimilaritySummary).mockResolvedValue(ok(summary(false)));
    render(<AssignmentSimilarityContainer role="ta" />);
    expect(await screen.findByRole('button', { name: 'Compare' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^dismiss |confirm all/i })).toBeNull();
  });

  it('says a failed load failed, and a failed review in a snackbar', async () => {
    const user = userEvent.setup();
    vi.mocked(listSimilarityGroups).mockResolvedValueOnce(failed('Could not load similar submissions'));
    render(<AssignmentSimilarityContainer role="teacher" />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load similar submissions');

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    vi.mocked(setSimilarityGroupStatus).mockResolvedValue(failed('This group has changed.'));
    await user.click(await screen.findByRole('button', { name: 'Dismiss all' }));
    await waitFor(() => expect(getNotifications()[0]?.message).toBe('This group has changed.'));
    expect(screen.getByText('3 similar submissions')).toBeTruthy();
  });

  it('filters on the server', async () => {
    const user = userEvent.setup();
    render(<AssignmentSimilarityContainer role="teacher" />);
    await screen.findByText('3 similar submissions');
    vi.mocked(listSimilarityGroups).mockResolvedValue(page([]));

    await user.type(screen.getByRole('searchbox'), 'zoe');
    await waitFor(() =>
      expect(listSimilarityGroups).toHaveBeenLastCalledWith(
        7,
        expect.objectContaining({ search: 'zoe', status: 'OPEN', page: 1 })
      )
    );
    await user.click(screen.getByRole('button', { name: 'Dismissed' }));
    await waitFor(() =>
      expect(listSimilarityGroups).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: 'DISMISSED' }))
    );
  });

  it('shows what a check left out, and waits for one that was asked for', async () => {
    const user = userEvent.setup();
    vi.mocked(getSimilaritySummary).mockResolvedValue(
      ok(summary(true, { warning: 'THRESHOLD_RAISED', appliedThreshold: 85, mostlySharedCount: 12 }))
    );
    vi.mocked(requestSimilarityScan).mockResolvedValue(ok(true));
    render(<AssignmentSimilarityContainer role="teacher" />);
    expect(await screen.findByText(/85%/)).toBeTruthy();
    expect(screen.getByText(/^12 submissions/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Check now' }));
    expect(requestSimilarityScan).toHaveBeenCalledWith(5);
    expect(screen.getByRole('button', { name: 'Checking...' }).hasAttribute('disabled')).toBe(true);
    vi.mocked(getSimilaritySummary).mockResolvedValue(
      ok(summary(true, { scannedAt: '2026-12-11T10:00:00.000Z' }))
    );
    expect(await screen.findByRole('button', { name: 'Check now' }, { timeout: 4000 })).toBeTruthy();
  });

  it('compares any two students of a group, and reviews the pair', async () => {
    const user = userEvent.setup();
    vi.mocked(setSimilarityFlagStatus).mockResolvedValue(ok(true));
    render(<AssignmentSimilarityContainer role="teacher" />);
    await user.click(await screen.findByRole('button', { name: 'Compare' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('let x;')).toBeTruthy();
    expect(compareSubmissionFiles).toHaveBeenCalledWith({
      submissionAId: 10,
      submissionBId: 20,
      fileA: 'a.js',
      fileB: 'b.js',
    });

    await user.click(dialog.getByRole('button', { name: 'Dismiss pair' }));
    expect(setSimilarityFlagStatus).toHaveBeenCalledWith(11, 'DISMISSED');
    expect(await dialog.findByRole('button', { name: 'Reopen' })).toBeTruthy();

    await user.click(dialog.getByRole('combobox', { name: 'Second student' }));
    // Not the student already on the other side
    expect(dialog.queryByRole('option', { name: 'Ada' })).toBeNull();
    await user.click(dialog.getByRole('option', { name: 'Cleo' }));
    await waitFor(() => expect(compareSubmissions).toHaveBeenLastCalledWith(10, 30));
  });
});

describe('Similarity in the grader', () => {
  const item = {
    solutionId: 1,
    stepId: 5,
    courseId: 3,
    assignmentId: 7,
    studentName: 'Ada',
    isStaffSubmission: false,
  } as GraderQueueItemDto;

  beforeEach(() => {
    vi.mocked(getSolutionSimilarity).mockResolvedValue(
      ok({
        total: 1,
        flags: [
          {
            flagId: 11,
            status: 'OPEN',
            matchType: 'CODE_SIMILARITY',
            score: 92,
            note: null,
            submissionId: 10,
            otherSubmissionId: 20,
            otherStudentName: 'Ben',
          },
        ],
      })
    );
  });

  it('shows who the work is similar to', async () => {
    const user = userEvent.setup();
    render(<>{taGraderSimilarity(item, false)}</>);
    expect(await screen.findByText('92% similar to Ben')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Compare with Ben' }));
    expect(compareSubmissions).toHaveBeenCalledWith(10, 20);
  });

  it('flags work by itself only with a note, or with another student', async () => {
    const user = userEvent.setup();
    vi.mocked(listSimilarityStudents).mockResolvedValue(
      ok([
        { solutionId: 1, studentName: 'Ada', studentEmail: 'ada@example.com' },
        { solutionId: 2, studentName: 'Ben', studentEmail: 'ben@example.com' },
      ])
    );
    vi.mocked(flagSimilarity).mockResolvedValue(ok(true));
    render(<>{taGraderSimilarity(item, false)}</>);
    await user.click(screen.getByRole('button', { name: 'Flag similarity' }));

    const submit = () => screen.getByRole('button', { name: 'Flag submission' });
    expect(submit().hasAttribute('disabled')).toBe(true);
    const picker = screen.getByLabelText('Similar to');
    await waitFor(() => expect(picker.hasAttribute('disabled')).toBe(false));
    await user.click(picker);
    expect(screen.queryByRole('option', { name: /Ada/ })).toBeNull();
    await user.click(screen.getByRole('option', { name: /Ben/ }));
    await user.click(submit());

    expect(flagSimilarity).toHaveBeenCalledWith(5, { solutionAId: 1, solutionBId: 2, note: undefined });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('adds no flags in an archived course, and shows nothing without any', async () => {
    const { container } = render(<>{taGraderSimilarity(item, true)}</>);
    expect(await screen.findByText('92% similar to Ben')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Flag similarity' })).toBeNull();
    cleanup();
    vi.mocked(getSolutionSimilarity).mockResolvedValue(ok({ total: 0, flags: [] }));
    render(<>{taGraderSimilarity(item, true)}</>);
    expect(container.textContent).toBe('');
  });

  it('leaves out work by course staff', () => {
    expect(taGraderSimilarity({ ...item, isStaffSubmission: true }, false)).toBeNull();
  });
});
