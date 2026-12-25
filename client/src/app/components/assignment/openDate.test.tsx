// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import { toStudentAssignment, type StudentCourse } from '@/app/components/dashboard';
import { ok } from '@/test/api';
import { StudentAssignmentView } from './StudentAssignmentView';
import { isAssignmentClosed, opensAt, type AttachmentsState, type StepSubmissionState } from './types';

const OPEN_DATE = new Date(new Date().getFullYear() + 1, 0, 8, 9).toISOString();

const assignment = (fields: object = {}) =>
  ok<AssignmentResponseDto>({
    id: 1,
    title: 'Lab',
    visableToStudents: true,
    beforeOpen: 'HIDE_STEPS',
    open_date: OPEN_DATE,
    isOpen: false,
    acceptsSubmissions: false,
    ...fields,
  }).data;

const attachments: AttachmentsState = {
  items: [],
  loading: false,
  error: null,
  uploadingNames: [],
  removingId: null,
  isAddingLink: false,
};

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

const show = (shown: AssignmentResponseDto) =>
  render(
    <StudentAssignmentView
      assignment={shown}
      steps={[]}
      loading={false}
      loadError={null}
      onRetry={vi.fn()}
      expandedStepIds={new Set()}
      onToggleStep={vi.fn()}
      submission={submission}
      today={new Date()}
      attachments={attachments}
      stepAttachments={() => attachments}
      gradeOverride={null}
    />
  );

afterEach(cleanup);

describe('an assignment that has not opened yet', () => {
  it('is not closed, and has an open date until the server says it opened', () => {
    expect(isAssignmentClosed(assignment())).toBe(false);
    expect(opensAt(assignment())).toBe(OPEN_DATE);
    expect(opensAt(assignment({ isOpen: true }))).toBeNull();
    expect(isAssignmentClosed(assignment({ isOpen: true }))).toBe(true);
  });

  it('says when the steps open instead of that there are none', () => {
    show(assignment());
    expect(screen.getByText(/Jan 8, \d{4} at 9:00 AM/, { selector: '[class*="notice"]' })).toBeTruthy();
    expect(screen.queryByText('No steps for this assignment yet')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Your progress' })).toBeNull();
    expect(screen.queryByText('Total points')).toBeNull();
  });

  it('shows the usual page once open', () => {
    show(assignment({ isOpen: true, acceptsSubmissions: true }));
    expect(screen.getByText('No steps for this assignment yet')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Your progress' })).toBeTruthy();
  });

  it("isn't work to do on the dashboard", () => {
    const course: StudentCourse = { id: 1, title: 'Course', label: '', term: '', role: 'student', needsGrading: 0 };
    expect(toStudentAssignment(assignment(), course, null)).toBeNull();
    expect(
      toStudentAssignment(assignment({ isOpen: true, acceptsSubmissions: true }), course, null)
    ).not.toBeNull();
  });
});
