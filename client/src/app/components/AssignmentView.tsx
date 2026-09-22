'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  getAssignmentById,
  updateAssignment,
  AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import {
  getSteps,
  getStepProgress,
  updateStep,
  StepResponseDto,
  StepProgressInfoDto,
  type StepContentType,
} from '@/lib/api/steps.api';
import type { SubmissionTypeEnum } from '@/lib/api/submission-type.api';
import { getProfile } from '@/lib/api/auth.api';
import { createSubmission } from '@/lib/api/submissions.api';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';
import {
  RichTextEditor,
  RichTextViewer,
  type JSONContent,
} from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import { PlainTextEditor } from '@/app/components/plain-text';
import { CreateStepModal } from '@/app/components/CreateStepModal';

interface StepDisplayItem extends StepResponseDto {
  title?: string;
  isComplete: boolean;
  isUnlocked: boolean;
  attemptsMade: number;
}

interface StepEditDraft {
  title: string;
  points: number;
  limitAttempts: boolean;
  max_attempts: number | null;
  step_html: string;
  contentType: StepContentType;
  step_json: JSONContent | null;
}

function isTipTapJson(content?: string | null): boolean {
  if (!content) return false;
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return Boolean(parsed && typeof parsed === 'object' && parsed.type === 'doc');
  } catch {
    return false;
  }
}

function getStepSubmissionTypeName(step: StepDisplayItem): SubmissionTypeEnum {
  const typeStr = step.submissionType?.type?.toLowerCase();
  if (typeStr === 'richtext') return 'RichText';
  if (typeStr === 'plaintext') return 'PlainText';
  if (typeStr === 'none') return 'None';
  if (typeStr === 'fileupload' || typeStr === 'file') return 'FileUpload';

  // Fallback by ID if type relation is unpopulated:
  // 1 = None, 2 = FileUpload, 3 = PlainText, 4 = RichText
  const subId =
    step.submissionType?.id ??
    (step as unknown as { submission_type_id?: number }).submission_type_id;
  if (subId === 1) return 'None';
  if (subId === 2) return 'FileUpload';
  if (subId === 3) return 'PlainText';
  if (subId === 4) return 'RichText';

  return 'FileUpload';
}

interface AssignmentViewProps {
  roleOverride?: 'teacher' | 'student' | 'ta';
}

function markdownToHtml(markdown: string): string {
  if (!markdown) return '';

  let html = markdown.replace(/\r\n/g, '\n');

  // Fenced Code blocks
  html = html.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<pre><code class="language-${lang || 'text'}">${escaped.trim()}</code></pre>`;
  });

  // Inline code
  html = html.replace(/`([^`]+)`/g, (_, code) => {
    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<code>${escaped}</code>`;
  });

  // Headers
  html = html.replace(/^###### (.*$)/gim, '<h6>$1</h6>');
  html = html.replace(/^##### (.*$)/gim, '<h5>$1</h5>');
  html = html.replace(/^#### (.*$)/gim, '<h4>$1</h4>');
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

  // Blockquotes
  html = html.replace(/^\> (.*$)/gim, '<blockquote>$1</blockquote>');

  // Horizontal Rules
  html = html.replace(/^---$/gim, '<hr/>');

  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');

  // Italics
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/_([^_]+)_/g, '<em>$1</em>');

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  // Lists (unordered)
  html = html.replace(/^\s*[-*+]\s+(.*$)/gim, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>(\n)?)+/g, '<ul>$&</ul>');

  // Paragraphs
  const blocks = html.split(/\n\n+/);
  html = blocks
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      if (
        trimmed.startsWith('<h') ||
        trimmed.startsWith('<pre') ||
        trimmed.startsWith('<ul') ||
        trimmed.startsWith('<ol') ||
        trimmed.startsWith('<blockquote') ||
        trimmed.startsWith('<hr')
      ) {
        return trimmed;
      }
      return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');

  return html;
}

function AssignmentViewContent({ roleOverride }: AssignmentViewProps) {
  const params = useParams();
  const pathname = usePathname();
  const assignmentId = params?.assignmentId
    ? Number(params.assignmentId)
    : params?.id
      ? Number(params.id)
      : 1;

  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepDisplayItem[]>([]);
  const [, setProgressInfo] = useState<StepProgressInfoDto | null>(null);
  const [loading, setLoading] = useState(true);

  const router = useRouter();

  // Role & Teacher / TA Controls State
  const [isTeacher, setIsTeacher] = useState(
    roleOverride === 'teacher' || pathname.startsWith('/teacher')
  );
  const [isTA, setIsTA] = useState(
    roleOverride === 'ta' || pathname.startsWith('/ta')
  );
  const [isEditMode, setIsEditMode] = useState(false);

  // Step Editing State
  const [editingStepId, setEditingStepId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<StepEditDraft>({
    title: '',
    points: 10,
    limitAttempts: false,
    max_attempts: 3,
    step_html: '',
    contentType: 'RICH_TEXT',
    step_json: null,
  });
  const [savingStepId, setSavingStepId] = useState<number | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Expanded steps tracking
  const [expandedStepIds, setExpandedStepIds] = useState<Set<number>>(new Set());

  // Per-step file selection for testing/submitting
  const [codeFiles, setCodeFiles] = useState<Record<number, File | null>>({});
  const [submittingStepId, setSubmittingStepId] = useState<number | null>(null);
  const [feedbacks, setFeedbacks] = useState<
    Record<number, { success: boolean; message: string }>
  >({});

  // Per-step rich text submission drafts (JSONContent)
  const [richTextSubmissions, setRichTextSubmissions] = useState<Record<number, JSONContent>>({});
  // Per-step plain text submission drafts
  const [plainTextSubmissions, setPlainTextSubmissions] = useState<Record<number, string>>({});

  // Create Step Modal State
  const [isCreateStepModalOpen, setIsCreateStepModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const handleTogglePublish = async () => {
    if (!assignment) return;
    const nextState = !assignment.visableToStudents;
    try {
      setIsPublishing(true);
      const res = await updateAssignment(assignment.id, {
        visableToStudents: nextState,
      });
      if (res.success && res.data) {
        setAssignment((prev) => (prev ? { ...prev, visableToStudents: nextState } : null));
      }
    } catch {
      // Handle error
    } finally {
      setIsPublishing(false);
    }
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const [assignRes, stepsRes, progressRes, profileRes] = await Promise.all([
        getAssignmentById(assignmentId),
        getSteps(assignmentId),
        getStepProgress(assignmentId).catch(() => ({ success: false, data: null })),
        getProfile().catch(() => ({ success: false, data: null })),
      ]);

      if (assignRes.success && assignRes.data) {
        setAssignment(assignRes.data);
      }

      // Determine teacher and TA roles
      let teacherFound = false;
      let taFound = false;

      if (roleOverride === 'teacher' || pathname.startsWith('/teacher')) {
        teacherFound = true;
      } else if (roleOverride === 'ta' || pathname.startsWith('/ta')) {
        taFound = true;
      } else if (profileRes.success && profileRes.data) {
        const role = profileRes.data.role?.toUpperCase();
        if (role === 'TEACHER' || role === 'PLATFORM_ADMIN') {
          teacherFound = true;
        } else if (role === 'TEACHING_ASSISTANT') {
          taFound = true;
        }
      } else if (assignRes.success && assignRes.data?.course) {
        const courseRole = (assignRes.data.course as Record<string, unknown>).role;
        if (typeof courseRole === 'string') {
          if (courseRole.toUpperCase() === 'TEACHER') {
            teacherFound = true;
          } else if (courseRole.toUpperCase() === 'TA' || courseRole.toUpperCase() === 'TEACHING_ASSISTANT') {
            taFound = true;
          }
        }
      }

      setIsTeacher(teacherFound);
      setIsTA(taFound);

      let progData: StepProgressInfoDto | null = null;
      if (progressRes.success && progressRes.data) {
        progData = progressRes.data;
        setProgressInfo(progData);
      }

      if (stepsRes.success && stepsRes.data) {
        const sorted = [...stepsRes.data].sort((a, b) => a.order - b.order);
        const mappedSteps: StepDisplayItem[] = sorted.map((step, idx) => {
          const progEntry = progData?.steps?.find((s) => s.stepId === step.id);
          const isSequential = assignRes.data?.stepProgressionMode === 'SEQUENTIAL';

          // In FREE mode, all steps are unlocked. In SEQUENTIAL mode, use isUnlocked or first step.
          const isUnlocked = isSequential
            ? progEntry?.isUnlocked ?? idx === 0
            : true;
          const isComplete = progEntry?.isComplete ?? false;

          return {
            ...step,
            isComplete,
            isUnlocked,
            attemptsMade: 0,
          };
        });

        setSteps(mappedSteps);

        // Auto-expand the first unlocked, incomplete step (or Step 1)
        const initialActive =
          mappedSteps.find((s) => s.isUnlocked && !s.isComplete) ?? mappedSteps[0];
        if (initialActive) {
          setExpandedStepIds(new Set([initialActive.id]));
        }
      }
    } catch (err: unknown) {
      console.error('Failed to load assignment steps:', err);
    } finally {
      setLoading(false);
    }
  }, [assignmentId, roleOverride, pathname]);

  const handleStepCreated = useCallback(
    (newStep: StepResponseDto) => {
      loadData();
      setExpandedStepIds((prev) => new Set([...prev, newStep.id]));
    },
    [loadData]
  );

  const nextOrder = steps.length > 0 ? Math.max(...steps.map((s) => s.order)) + 1 : 1;

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleStep = (step: StepDisplayItem) => {
    const isLocked =
      assignment?.stepProgressionMode === 'SEQUENTIAL' &&
      !step.isUnlocked &&
      !isEditMode;

    if (isLocked) return;

    setExpandedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(step.id)) {
        next.delete(step.id);
        if (editingStepId === step.id) {
          setEditingStepId(null);
        }
      } else {
        next.add(step.id);
      }
      return next;
    });
  };

  const handleStartEditStep = (step: StepDisplayItem) => {
    setExpandedStepIds((prev) => new Set([...prev, step.id]));
    setEditingStepId(step.id);
    setEditError(null);
    const isHtml =
      step.contentType === 'HTML' ||
      (!step.contentType && !isTipTapJson(step.step_html));
    let initialJson: JSONContent | null = null;
    if (!isHtml && step.step_html) {
      try {
        initialJson = JSON.parse(step.step_html.trim());
      } catch {
        initialJson = null;
      }
    }
    setEditDraft({
      title: step.title || `Step ${step.order}`,
      points: step.points ?? 10,
      limitAttempts: step.max_attempts != null,
      max_attempts: step.max_attempts ?? 3,
      step_html: step.step_html || '',
      contentType: isHtml ? 'HTML' : 'RICH_TEXT',
      step_json: initialJson,
    });
  };

  const handleCancelEditStep = () => {
    setEditingStepId(null);
    setEditError(null);
  };

  const handleEditHtmlFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        setEditDraft((d) => ({ ...d, step_html: text }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveStep = async (stepId: number) => {
    try {
      setSavingStepId(stepId);
      setEditError(null);

      let finalContent: string;
      if (editDraft.contentType === 'RICH_TEXT') {
        finalContent = JSON.stringify(
          editDraft.step_json ?? {
            type: 'doc',
            content: [{ type: 'paragraph' }],
          }
        );
      } else {
        finalContent = editDraft.step_html;
      }

      const finalMaxAttempts = editDraft.limitAttempts
        ? Number(editDraft.max_attempts) || 1
        : null;

      const res = await updateStep(stepId, {
        title: editDraft.title.trim() || undefined,
        points: Number(editDraft.points) || 10,
        max_attempts: finalMaxAttempts,
        step_html: finalContent,
        content_type: editDraft.contentType,
      });

      if (res.success) {
        setSteps((prev) =>
          prev.map((s) => {
            if (s.id === stepId) {
              return {
                ...s,
                title: editDraft.title.trim(),
                points: Number(editDraft.points) || 10,
                max_attempts: finalMaxAttempts,
                step_html: finalContent,
                contentType: editDraft.contentType,
              };
            }
            return s;
          })
        );
        setEditingStepId(null);
      } else {
        setEditError(res.error?.message ?? 'Failed to update step.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred while saving.';
      setEditError(message);
    } finally {
      setSavingStepId(null);
    }
  };

  const handleFileSelect = (stepId: number, file: File | null) => {
    setCodeFiles((prev) => ({ ...prev, [stepId]: file }));
    setFeedbacks((prev) => {
      const next = { ...prev };
      delete next[stepId];
      return next;
    });
  };

  const handleSubmitRichText = async (step: StepDisplayItem, isTestOnly = false) => {
    const jsonContent = richTextSubmissions[step.id];
    if (!jsonContent || !jsonContent.content || jsonContent.content.length === 0) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please enter content for your rich text submission.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission({
        step_id: step.id,
        content: isTestOnly ? 'TEST_RUN' : JSON.stringify(jsonContent),
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Rich text submission sent successfully!',
          },
        }));
        await loadData();
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit rich text solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while submitting.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  const handleSubmitPlainText = async (step: StepDisplayItem, isTestOnly = false) => {
    const text = plainTextSubmissions[step.id]?.trim();
    if (!text) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please enter content for your plain text submission.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission({
        step_id: step.id,
        content: isTestOnly ? 'TEST_RUN' : text,
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Plain text submission sent successfully!',
          },
        }));
        await loadData();
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit plain text solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while submitting.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  const handleSubmitStep = async (step: StepDisplayItem, isTestOnly = false) => {
    const file = codeFiles[step.id];
    if (!file) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please select a code file first.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission(
        {
          step_id: step.id,
          content: isTestOnly
            ? 'TEST_RUN'
            : isCheckoff
              ? 'CHECKOFF_REQUEST'
              : 'OFFICIAL_SUBMISSION',
        },
        file,
      );

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Step submitted successfully! Your submission is being evaluated.',
          },
        }));

        // Refresh progress
        const progRes = await getStepProgress(assignmentId);
        if (progRes.success && progRes.data) {
          setProgressInfo(progRes.data);
          setSteps((prev) =>
            prev.map((s) => {
              const entry = progRes.data?.steps?.find((p) => p.stepId === s.id);
              return {
                ...s,
                isComplete: entry?.isComplete ?? s.isComplete,
                isUnlocked:
                  assignment?.stepProgressionMode === 'SEQUENTIAL'
                    ? entry?.isUnlocked ?? s.isUnlocked
                    : true,
              };
            }),
          );
        }
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  const totalStepsCount = steps.length;
  const completedStepsCount = steps.filter((s) => s.isComplete).length;

  return (
    <div className={styles.assignmentContainer}>
      {/* Title with horizontal line and steps complete counter */}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            {assignment?.title ?? 'Assignment'}
          </h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <div className={styles.titleMetaRow}>
          <p className={styles.description}>
            {/* Optional description */}
          </p>

          <div className={styles.titleMetaRight}>
            {isTeacher && (
              <div className={styles.teacherControls}>
                <button
                  type="button"
                  className={`${styles.publishBtn} ${assignment?.visableToStudents ? styles.publishBtnPublished : ''
                    }`}
                  onClick={handleTogglePublish}
                  disabled={isPublishing}
                  title={
                    assignment?.visableToStudents
                      ? 'Assignment is published to students (click to unpublish)'
                      : 'Publish assignment to make it visible to students'
                  }
                >
                  {assignment?.visableToStudents ? (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                  <span>
                    {isPublishing
                      ? 'Updating...'
                      : assignment?.visableToStudents
                        ? 'Published'
                        : 'Publish to Students'}
                  </span>
                </button>

                {/* Edit mode toggle */}
                <button
                  type="button"
                  className={`${styles.editModeBtn} ${isEditMode ? styles.editModeBtnActive : ''
                    }`}
                  onClick={() => {
                    setIsEditMode((prev) => {
                      const next = !prev;
                      if (!next) {
                        setEditingStepId(null);
                      }
                      return next;
                    });
                  }}
                  title={
                    isEditMode
                      ? 'Exit edit mode'
                      : 'Enable edit mode to view and edit all steps'
                  }
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span>{isEditMode ? 'Exit Editing Mode' : 'Edit Mode'}</span>
                </button>
              </div>
            )}

            <span className={styles.stepsCountText}>
              {completedStepsCount}/{totalStepsCount} steps complete
            </span>
          </div>
        </div>
      </div>

      {/* Steps List Heading */}
      <div className={styles.stepsSectionHeader}>
        <h2 className={styles.stepsSectionTitle}>Steps</h2>
        {isTeacher && (
          <button
            type="button"
            className={styles.addStepSecondaryBtn}
            onClick={() => setIsCreateStepModalOpen(true)}
            title="Add a new step"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Add Step</span>
          </button>
        )}
      </div>

      {/* Steps List */}
      <div className={styles.stepsList}>
        {loading ? (
          <div className={styles.emptyState}>Loading assignment steps...</div>
        ) : steps.length === 0 ? (
          <div className={styles.emptyState}>
            <p>No steps for this assignment yet.</p>
            {isTeacher && (
              <button
                type="button"
                className={styles.emptyStateCreateBtn}
                onClick={() => setIsCreateStepModalOpen(true)}
              >
                Create First Step
              </button>
            )}
          </div>
        ) : (
          steps.map((step) => {
            const isExpanded = expandedStepIds.has(step.id);
            const isLocked =
              assignment?.stepProgressionMode === 'SEQUENTIAL' &&
              !step.isUnlocked &&
              !isEditMode;
            const isEditingThisStep = isEditMode && editingStepId === step.id;

            return (
              <div
                key={step.id}
                className={`${styles.stepCard} ${isExpanded ? styles.stepCardExpanded : ''
                  } ${isLocked ? styles.stepCardLocked : ''}`}
              >
                {/* Step Header */}
                <div
                  className={`${styles.stepHeader} ${isLocked ? styles.stepHeaderLocked : ''
                    }`}
                  onClick={() => toggleStep(step)}
                  role="button"
                  tabIndex={isLocked ? -1 : 0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      toggleStep(step);
                    }
                  }}
                  aria-expanded={isExpanded}
                  aria-disabled={isLocked}
                >
                  <div className={styles.stepHeaderLeft}>
                    {isLocked ? (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={styles.lockIcon}
                        aria-hidden="true"
                      >
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    ) : (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`${styles.chevron} ${isExpanded ? styles.chevronOpen : ''
                          }`}
                        aria-hidden="true"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    )}

                    <span className={styles.stepName}>
                      {step.title || `Step ${step.order}`}
                    </span>
                  </div>

                  <div className={styles.stepHeaderRight}>
                    {step.isComplete ? (
                      <span className={styles.stepCompleteBadge}>
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Complete
                      </span>
                    ) : isLocked ? (
                      <span className={styles.stepLockedBadge}>Locked</span>
                    ) : (
                      <span className={styles.stepPointsBadge}>
                        {step.points ?? 10} pts
                      </span>
                    )}

                    {(isTeacher || isTA) && (
                      <button
                        type="button"
                        className={styles.stepGradeBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          const cId = params?.courseId
                            ? Number(params.courseId)
                            : assignment?.course?.id ?? 1;
                          const rPrefix = isTeacher ? 'teacher' : 'ta';
                          router.push(
                            `/${rPrefix}/courses/${cId}/assignments/${assignmentId}/grading/${step.id}`
                          );
                        }}
                        aria-label={`Grade submissions for ${step.title || `Step ${step.order}`}`}
                        title="Grade Submissions"
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                          <path d="m9 14 2 2 4-4" />
                        </svg>
                        <span>Grade</span>
                      </button>
                    )}

                    {isEditMode && !isEditingThisStep && (
                      <button
                        type="button"
                        className={styles.stepEditBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartEditStep(step);
                        }}
                        aria-label={`Edit ${step.title || `Step ${step.order}`}`}
                        title="Edit step details"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Step Body */}
                {isExpanded && (!isLocked || isEditMode) && (
                  <div className={styles.stepBody}>
                    {isEditingThisStep ? (
                      /* Inline Step Editing Form */
                      <div className={styles.stepEditForm}>
                        {editError && (
                          <div className={styles.editErrorAlert} role="alert">
                            {editError}
                          </div>
                        )}

                        <div className={styles.editFormGrid}>
                          <div className={styles.editFieldGroup}>
                            <label className={styles.editLabel} htmlFor={`edit-title-${step.id}`}>
                              Step Title
                            </label>
                            <input
                              id={`edit-title-${step.id}`}
                              className={styles.editInput}
                              type="text"
                              value={editDraft.title}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, title: e.target.value }))
                              }
                              placeholder={`Step ${step.order}`}
                            />
                          </div>

                          <div className={styles.editFieldGroup}>
                            <label className={styles.editLabel} htmlFor={`edit-pts-${step.id}`}>
                              Points
                            </label>
                            <input
                              id={`edit-pts-${step.id}`}
                              className={styles.editInput}
                              type="number"
                              min="0"
                              value={editDraft.points}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  points: Number(e.target.value),
                                }))
                              }
                            />
                          </div>

                          <div className={styles.editFieldGroup}>
                            <label className={styles.editLabel}>
                              Attempt Limits
                            </label>
                            <div className={styles.attemptsToggleWrapper}>
                              <label className={styles.checkboxLabel}>
                                <input
                                  type="checkbox"
                                  className={styles.checkbox}
                                  checked={editDraft.limitAttempts}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      limitAttempts: e.target.checked,
                                    }))
                                  }
                                />
                                <span>Limit number of attempts</span>
                              </label>
                              {editDraft.limitAttempts ? (
                                <input
                                  id={`edit-attempts-${step.id}`}
                                  className={styles.editInput}
                                  type="number"
                                  min="1"
                                  required
                                  value={editDraft.max_attempts ?? 3}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      max_attempts: Number(e.target.value),
                                    }))
                                  }
                                />
                              ) : (
                                <span className={styles.unlimitedAttemptsHint}>
                                  Unlimited attempts allowed
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className={styles.editFieldGroup}>
                          <label className={styles.editLabel}>Instructions Format</label>
                          <div className={styles.contentTypeToggle} role="tablist" aria-label="Instructions format">
                            <button
                              type="button"
                              className={`${styles.contentTypeBtn} ${editDraft.contentType === 'RICH_TEXT'
                                  ? styles.contentTypeBtnActive
                                  : ''
                                }`}
                              onClick={() =>
                                setEditDraft((d) => ({ ...d, contentType: 'RICH_TEXT' }))
                              }
                              role="tab"
                              aria-selected={editDraft.contentType === 'RICH_TEXT'}
                            >
                              Rich Text (TipTap JSON)
                            </button>
                            <button
                              type="button"
                              className={`${styles.contentTypeBtn} ${editDraft.contentType === 'HTML'
                                  ? styles.contentTypeBtnActive
                                  : ''
                                }`}
                              onClick={() =>
                                setEditDraft((d) => ({ ...d, contentType: 'HTML' }))
                              }
                              role="tab"
                              aria-selected={editDraft.contentType === 'HTML'}
                            >
                              Full-Page HTML
                            </button>
                          </div>
                        </div>

                        {editDraft.contentType === 'RICH_TEXT' ? (
                          <div className={styles.editFieldGroup}>
                            <label className={styles.editLabel}>Instructions (Rich Text)</label>
                            <RichTextEditor
                              initialContent={editDraft.step_json ?? editDraft.step_html}
                              onChange={(json) =>
                                setEditDraft((d) => ({ ...d, step_json: json }))
                              }
                              placeholder="Type rich text instructions for students..."
                              minHeight="200px"
                              maxHeight="400px"
                            />
                          </div>
                        ) : (
                          <div className={styles.editFieldGroup}>
                            <label className={styles.editLabel}>
                              Instructions (Full-Page HTML)
                            </label>
                            <div className={styles.htmlUploadSection}>
                              <div className={styles.htmlUploadBox}>
                                <input
                                  id={`edit-html-file-${step.id}`}
                                  type="file"
                                  accept=".html,.htm"
                                  style={{ display: 'none' }}
                                  onChange={handleEditHtmlFileUpload}
                                />
                                <div className={styles.htmlUploadActions}>
                                  <button
                                    type="button"
                                    className={styles.htmlUploadBtn}
                                    onClick={() =>
                                      document.getElementById(`edit-html-file-${step.id}`)?.click()
                                    }
                                  >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                      <polyline points="17 8 12 3 7 8" />
                                      <line x1="12" y1="3" x2="12" y2="15" />
                                    </svg>
                                    <span>Upload / Replace HTML File</span>
                                  </button>
                                </div>
                              </div>

                              <div className={styles.editFieldGroup}>
                                <label className={styles.editLabel} htmlFor={`edit-html-${step.id}`}>
                                  Raw HTML / Markdown Code
                                </label>
                                <textarea
                                  id={`edit-html-${step.id}`}
                                  className={styles.editTextarea}
                                  rows={6}
                                  value={editDraft.step_html}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      step_html: e.target.value,
                                    }))
                                  }
                                  placeholder="Type HTML document or raw markdown for students..."
                                />
                              </div>

                              {/* Live preview for teacher */}
                              <div className={styles.htmlPreviewContainer}>
                                <div className={styles.htmlPreviewHeader}>
                                  <div className={styles.htmlPreviewTitle}>
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                      <circle cx="12" cy="12" r="3" />
                                    </svg>
                                    <span>Live Preview (Student View)</span>
                                  </div>
                                  <span className={styles.htmlPreviewBadge}>Isolated Frame</span>
                                </div>
                                <div className={styles.htmlPreviewBody}>
                                  <HtmlViewer
                                    html={editDraft.step_html}
                                    fallbackText="Upload an HTML file or enter code to preview."
                                    minHeight="200px"
                                    maxHeight="360px"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className={styles.editActionsRow}>
                          <button
                            type="button"
                            className={styles.cancelStepBtn}
                            onClick={handleCancelEditStep}
                            disabled={savingStepId === step.id}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={styles.saveStepBtn}
                            onClick={() => handleSaveStep(step.id)}
                            disabled={savingStepId === step.id}
                          >
                            {savingStepId === step.id ? 'Saving...' : 'Save Step'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Instructions Content */}
                        <div className={styles.instructionsWrapper}>
                          {step.contentType === 'HTML' ||
                            (!step.contentType && !isTipTapJson(step.step_html)) ? (
                            <HtmlViewer
                              html={step.step_html}
                              fallbackText="Complete the instructions and submit your work below."
                            />
                          ) : (
                            <RichTextViewer
                              content={step.step_html}
                              fallbackText="Complete the instructions and submit your work below."
                            />
                          )}
                        </div>

                        {/* Step Submissions Area */}
                        {(() => {
                          const subType = getStepSubmissionTypeName(step);

                          if (subType === 'None') {
                            return (
                              <div className={styles.submissionArea}>
                                <div className={styles.noSubmissionNotice}>
                                  <svg
                                    width="18"
                                    height="18"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                  >
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="12" y1="8" x2="12" y2="12" />
                                    <line x1="12" y1="16" x2="12.01" y2="16" />
                                  </svg>
                                  <span>
                                    No submission required for this step. Review instructions above and proceed to your next step.
                                  </span>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className={styles.submissionArea}>
                              <h3 className={styles.submissionAreaTitle}>Submit Solution</h3>

                              {feedbacks[step.id] && (
                                <div
                                  className={`${styles.feedbackAlert} ${feedbacks[step.id].success
                                      ? styles.feedbackAlertSuccess
                                      : styles.feedbackAlertError
                                    }`}
                                  role="alert"
                                >
                                  {feedbacks[step.id].message}
                                </div>
                              )}

                              {subType === 'RichText' && (
                                <div className={styles.richTextSubmitWrapper}>
                                  <RichTextEditor
                                    initialContent={richTextSubmissions[step.id]}
                                    onChange={(json) =>
                                      setRichTextSubmissions((prev) => ({
                                        ...prev,
                                        [step.id]: json,
                                      }))
                                    }
                                    placeholder="Type or format your rich text answer here..."
                                    minHeight="140px"
                                    maxHeight="280px"
                                  />
                                  <div className={styles.richTextSubmitFooter}>
                                    <div className={styles.attemptsInfoRow}>
                                      <span>
                                        {step.max_attempts != null
                                          ? `Max attempts: ${step.max_attempts}`
                                          : 'Unlimited attempts'}
                                      </span>
                                      {step.points !== undefined && (
                                        <span>Worth: {step.points} points</span>
                                      )}
                                    </div>

                                    {step.gradingType?.type !== 'NONE' ? (
                                      <div className={styles.submissionButtons}>
                                        {step.gradingType?.type === 'AUTOGRADE' && (
                                          <button
                                            type="button"
                                            className={styles.testSolutionBtn}
                                            onClick={() => handleSubmitRichText(step, true)}
                                            disabled={
                                              submittingStepId === step.id ||
                                              !richTextSubmissions[step.id] ||
                                              !richTextSubmissions[step.id].content ||
                                              richTextSubmissions[step.id].content!.length === 0
                                            }
                                          >
                                            {submittingStepId === step.id
                                              ? 'Running...'
                                              : 'Run Test'}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className={
                                            step.gradingType?.type === 'CHECKOFF'
                                              ? styles.checkoffRequestBtn
                                              : styles.submitSolutionBtn
                                          }
                                          onClick={() => handleSubmitRichText(step, false)}
                                          disabled={
                                            submittingStepId === step.id ||
                                            !richTextSubmissions[step.id] ||
                                            !richTextSubmissions[step.id].content ||
                                            richTextSubmissions[step.id].content!.length === 0
                                          }
                                        >
                                          {submittingStepId === step.id
                                            ? 'Submitting...'
                                            : step.gradingType?.type === 'CHECKOFF'
                                              ? 'Request Checkoff'
                                              : 'Submit Rich Text'}
                                        </button>
                                      </div>
                                    ) : (
                                      <span className={styles.notGradedNotice}>
                                        This step is not graded.
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {subType === 'PlainText' && (
                                <div className={styles.plainTextSubmitWrapper}>
                                  <PlainTextEditor
                                    value={plainTextSubmissions[step.id] ?? ''}
                                    onChange={(text) =>
                                      setPlainTextSubmissions((prev) => ({
                                        ...prev,
                                        [step.id]: text,
                                      }))
                                    }
                                    placeholder="Type your plain text answer here..."
                                    minHeight="140px"
                                    maxHeight="280px"
                                  />
                                  <div className={styles.plainTextSubmitFooter}>
                                    <div className={styles.attemptsInfoRow}>
                                      <span>
                                        {step.max_attempts != null
                                          ? `Max attempts: ${step.max_attempts}`
                                          : 'Unlimited attempts'}
                                      </span>
                                      {step.points !== undefined && (
                                        <span>Worth: {step.points} points</span>
                                      )}
                                    </div>

                                    {step.gradingType?.type !== 'NONE' ? (
                                      <div className={styles.submissionButtons}>
                                        {step.gradingType?.type === 'AUTOGRADE' && (
                                          <button
                                            type="button"
                                            className={styles.testSolutionBtn}
                                            onClick={() => handleSubmitPlainText(step, true)}
                                            disabled={
                                              submittingStepId === step.id ||
                                              !plainTextSubmissions[step.id]?.trim()
                                            }
                                          >
                                            {submittingStepId === step.id
                                              ? 'Running...'
                                              : 'Run Test'}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className={
                                            step.gradingType?.type === 'CHECKOFF'
                                              ? styles.checkoffRequestBtn
                                              : styles.submitSolutionBtn
                                          }
                                          onClick={() => handleSubmitPlainText(step, false)}
                                          disabled={
                                            submittingStepId === step.id ||
                                            !plainTextSubmissions[step.id]?.trim()
                                          }
                                        >
                                          {submittingStepId === step.id
                                            ? 'Submitting...'
                                            : step.gradingType?.type === 'CHECKOFF'
                                              ? 'Request Checkoff'
                                              : 'Submit Plain Text'}
                                        </button>
                                      </div>
                                    ) : (
                                      <span className={styles.notGradedNotice}>
                                        This step is not graded.
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {subType === 'FileUpload' && (
                                <>
                                  <div className={styles.uploadRow}>
                                    <div className={styles.fileInputGroup}>
                                      <label className={styles.fileInputLabel}>
                                        <input
                                          type="file"
                                          accept=".zip,application/zip,application/x-zip-compressed"
                                          className={styles.fileInputHidden}
                                          onChange={(e) =>
                                            handleFileSelect(
                                              step.id,
                                              e.target.files && e.target.files[0]
                                                ? e.target.files[0]
                                                : null,
                                            )
                                          }
                                          disabled={submittingStepId === step.id}
                                        />
                                        <span className={styles.fileSelectButton}>
                                          <svg
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            aria-hidden="true"
                                          >
                                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                            <polyline points="17 8 12 3 7 8" />
                                            <line x1="12" y1="3" x2="12" y2="15" />
                                          </svg>
                                          <span>
                                            {codeFiles[step.id]
                                              ? codeFiles[step.id]!.name
                                              : 'Choose code file...'}
                                          </span>
                                        </span>
                                      </label>

                                      {codeFiles[step.id] && (
                                        <button
                                          type="button"
                                          className={styles.clearFileBtn}
                                          onClick={() => handleFileSelect(step.id, null)}
                                          title="Remove selected file"
                                          aria-label="Remove selected file"
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </div>

                                    {step.gradingType?.type !== 'NONE' && (
                                      <div className={styles.submissionButtons}>
                                        {step.gradingType?.type === 'AUTOGRADE' && (
                                          <button
                                            type="button"
                                            className={styles.testSolutionBtn}
                                            onClick={() => handleSubmitStep(step, true)}
                                            disabled={
                                              submittingStepId === step.id || !codeFiles[step.id]
                                            }
                                          >
                                            {submittingStepId === step.id
                                              ? 'Running...'
                                              : 'Run Test'}
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          className={
                                            step.gradingType?.type === 'CHECKOFF'
                                              ? styles.checkoffRequestBtn
                                              : styles.submitSolutionBtn
                                          }
                                          onClick={() => handleSubmitStep(step, false)}
                                          disabled={
                                            submittingStepId === step.id || !codeFiles[step.id]
                                          }
                                        >
                                          {submittingStepId === step.id
                                            ? 'Submitting...'
                                            : step.gradingType?.type === 'CHECKOFF'
                                              ? 'Request Checkoff'
                                              : 'Submit Solution'}
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  <div className={styles.attemptsInfoRow}>
                                    <span>
                                      {step.max_attempts != null
                                        ? `Max attempts: ${step.max_attempts}`
                                        : 'Unlimited attempts'}
                                    </span>
                                    {step.points !== undefined && (
                                      <span>Worth: {step.points} points</span>
                                    )}
                                    {step.gradingType?.type === 'NONE' && (
                                      <span className={styles.notGradedNotice}>
                                        This step is not graded.
                                      </span>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {isTeacher && steps.length > 0 && (
          <button
            type="button"
            className={styles.addStepCard}
            onClick={() => setIsCreateStepModalOpen(true)}
            title="Add a new step"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Add Step</span>
          </button>
        )}
      </div>

      {/* Create Step Modal */}
      {isTeacher && (
        <CreateStepModal
          isOpen={isCreateStepModalOpen}
          onClose={() => setIsCreateStepModalOpen(false)}
          assignmentId={assignmentId}
          nextOrder={nextOrder}
          onStepCreated={handleStepCreated}
        />
      )}
    </div>
  );
}

export function AssignmentView(props: AssignmentViewProps) {
  return (
    <Suspense fallback={null}>
      <AssignmentViewContent {...props} />
    </Suspense>
  );
}
