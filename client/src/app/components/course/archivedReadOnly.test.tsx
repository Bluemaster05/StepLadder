import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StudentCourseView } from './StudentCourseView';
import { EditCourseModal } from './EditCourseModal';
import { TeacherAssignmentView, StudentAssignmentView } from '../assignment';
import { GradingPanel } from '../assignment-grader/GradingPanel';
import { emptyContentDraft } from '@/app/components/content-editor';
import {
  EMPTY_ASSIGNMENT_OVERVIEW,
  type AttachmentsState,
  type StepDisplayItem,
  type StepSubmissionState,
} from '../assignment/types';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';

const EMPTY_ATTACHMENTS: AttachmentsState = {
  items: [],
  loading: false,
  error: null,
  uploadingNames: [],
  removingId: null,
  isAddingLink: false,
};

const EMPTY_SUBMISSION: StepSubmissionState = {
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

const EMPTY_OVERVIEW = EMPTY_ASSIGNMENT_OVERVIEW;

function archivedAssignment(): AssignmentResponseDto {
  return {
    id: 10,
    title: 'Lab 1',
    visableToStudents: true,
    isClosed: false,
    allowLateSubmissions: false,
    acceptsSubmissions: true,
    beforeOpen: 'HIDE_ASSIGNMENT',
    isOpen: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    instructionsFormat: 'RICH_TEXT',
    course: {
      id: 1,
      title: 'Algorithms',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      archivedAt: '2026-12-01T00:00:00.000Z',
      teacher_id: 2,
    },
  };
}

function sampleStep(overrides: Partial<StepDisplayItem> = {}): StepDisplayItem {
  return {
    id: 20,
    order: 1,
    title: 'Implement sort',
    points: 10,
    isDraft: false,
    isComplete: false,
    isUnlocked: true,
    attemptsMade: 0,
    submissionStatus: 'IN_PROGRESS',
    contentType: 'RICH_TEXT',
    gradingNotesFormat: 'RICH_TEXT',
    gradingType: { id: 1, type: 'CHECKOFF' },
    submissionType: { id: 1, type: 'PlainText' },
    assignment: 10,
    maxUploadMb: 25,
    ...overrides,
  } as StepDisplayItem;
}

describe('Archived course read-only views', () => {
  it('shows archived notice and hides Up next in StudentCourseView', () => {
    render(
      <StudentCourseView
        mute={{ muted: false, saving: false, loadError: null, onRetry: vi.fn(), onToggle: vi.fn() }}
        courseId={1}
        course={{ title: 'Algorithms', sequence: 'Sequence 1', term: 'Fall 2026' }}
        assignments={[
          {
            id: 10,
            title: 'Lab 1',
            dueDateText: 'Oct 1',
            dueDate: '2026-10-01T12:00:00.000Z',
            progressPercent: 50,
            isStarted: true,
            statusLabel: 'In progress',
            opensAt: null,
            isClosed: false,
            visableToStudents: true,
          },
        ]}
        loading={false}
        loadError={null}
        onRetry={vi.fn()}
        today={new Date('2026-12-10T00:00:00.000Z')}
        archived
      />
    );

    expect(screen.getByText('Archived')).toBeTruthy();
    expect(screen.getByText(/submissions are closed/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /continue assignment/i })).toBeNull();
  });

  it('disables form fields and hides Save changes in EditCourseModal when archived', () => {
    render(
      <EditCourseModal
        isOpen
        onClose={vi.fn()}
        form={{
          title: 'Algorithms',
          setTitle: vi.fn(),
          sequenceNumber: '1',
          setSequenceNumber: vi.fn(),
          semester: 'Fall',
          setSemester: vi.fn(),
          year: '2026',
          setYear: vi.fn(),
          isSubmitting: false,
          errorMessage: null,
          handleSubmit: vi.fn(),
          archived: true,
          archiveBusy: false,
          courseTitle: 'Algorithms',
          confirmingArchive: false,
          handleToggleArchived: vi.fn(),
          confirmArchive: vi.fn(),
          cancelArchive: vi.fn(),
        }}
      />
    );

    expect(screen.getByPlaceholderText<HTMLInputElement>('Course Title').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull();
    expect(screen.getByRole('button', { name: /unarchive course/i })).toBeTruthy();
  });

  it('hides assignment, step, resource, and test-submission controls in TeacherAssignmentView when archived', () => {
    const step = sampleStep();
    render(
      <TeacherAssignmentView
        assignment={archivedAssignment()}
        steps={[step]}
        loading={false}
        loadError={null}
        onRetry={vi.fn()}
        expandedStepIds={new Set([step.id])}
        onToggleStep={vi.fn()}
        submission={EMPTY_SUBMISSION}
        today={new Date('2026-12-10T00:00:00.000Z')}
        attachments={EMPTY_ATTACHMENTS}
        stepAttachments={() => EMPTY_ATTACHMENTS}
        attachmentAccept=".pdf"
        onUploadAttachments={vi.fn()}
        onAddAttachmentLink={vi.fn().mockResolvedValue(true)}
        onRemoveAttachment={vi.fn()}
        instructionsEditing={{
          isEditing: false,
          draft: emptyContentDraft(),
          isSaving: false,
          error: null,
          resetKey: 0,
          onStart: vi.fn(),
          onChange: vi.fn(),
          onSave: vi.fn(),
          onCancel: vi.fn(),
        }}
        overview={EMPTY_OVERVIEW}
        onOpenCreateStep={vi.fn()}
        onOpenStepEditor={vi.fn()}
        createStepModal={<div data-testid="step-modal" />}
        onEditSettings={vi.fn()}
        settingsModal={<div data-testid="settings-modal" />}
      />
    );

    expect(screen.getByText(/archived and read-only/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /settings/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /create step/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add files/i })).toBeNull();
    expect(screen.queryByText(/test this step/i)).toBeNull();
    expect(screen.queryByTestId('step-modal')).toBeNull();
    expect(screen.queryByTestId('settings-modal')).toBeNull();
  });

  it('hides answer submission and re-attempt controls in StudentAssignmentView when archived', () => {
    const step = sampleStep();
    render(
      <StudentAssignmentView
        assignment={archivedAssignment()}
        steps={[step]}
        gradeOverride={null}
        loading={false}
        loadError={null}
        onRetry={vi.fn()}
        expandedStepIds={new Set([step.id])}
        onToggleStep={vi.fn()}
        submission={EMPTY_SUBMISSION}
        today={new Date('2026-12-10T00:00:00.000Z')}
        attachments={EMPTY_ATTACHMENTS}
        stepAttachments={() => EMPTY_ATTACHMENTS}
        onCompleteStep={vi.fn()}
      />
    );

    expect(screen.getByText(/archived and read-only/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /submit step/i })).toBeNull();
    expect(screen.queryByPlaceholderText(/type your answer/i)).toBeNull();
  });

  it('renders GradingPanel read-only when course is archived', () => {
    const latest: SubmissionResponseDto = {
      id: 99,
      content: 'my answer',
      status: 'AWAITING_REVIEW',
      feedbackHtml: '',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      solution: { id: 1, attempts: 1, user: 7, step: 20 },
    };
    const step: StepResponseDto = {
      id: 20,
      points: 10,
      order: 1,
      isDraft: false,
      gradePolicy: 'HIGHEST',
      contentType: 'RICH_TEXT',
      gradingNotesFormat: 'RICH_TEXT',
      gradingNotes: null,
      gradingType: { id: 1, type: 'CHECKOFF' },
      submissionType: { id: 1, type: 'PlainText' },
      assignment: 10,
      maxUploadMb: 25,
    };

    render(
      <GradingPanel
        latest={latest}
        step={step}
        readOnly
        isScoredAutomatically={false}
        latestAttemptNumber={1}
        viewedAttemptNumber={1}
        draft={{ grade: '', feedback: '' }}
        graderName=""
        isSaving={false}
        isAutograding={false}
        onDraftChange={vi.fn()}
        onSaveGrade={vi.fn()}
        onBackToLatest={vi.fn()}
        earnedGrade={null}
        gradeOverride={null}
      />
    );

    expect(screen.getByText('Not graded')).toBeTruthy();
    expect(screen.getByText(/archived and read-only/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /submit grade/i })).toBeNull();
    expect(screen.queryByLabelText(/score/i)).toBeNull();
  });
});
