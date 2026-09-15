'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams, usePathname } from 'next/navigation';
import {
  getAssignmentById,
  AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import {
  getSteps,
  getStepProgress,
  updateStep,
  StepResponseDto,
  StepProgressInfoDto,
} from '@/lib/api/steps.api';
import { getProfile } from '@/lib/api/auth.api';
import { createSubmission } from '@/lib/api/submissions.api';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

interface StepDisplayItem extends StepResponseDto {
  title?: string;
  isComplete: boolean;
  isUnlocked: boolean;
  attemptsMade: number;
}

interface StepEditDraft {
  title: string;
  points: number;
  max_attempts: number;
  step_html: string;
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

  // Role & Teacher Controls State
  const [isTeacher, setIsTeacher] = useState(
    roleOverride === 'teacher' || pathname.startsWith('/teacher')
  );
  const [isEditMode, setIsEditMode] = useState(false);

  // Step Editing State
  const [editingStepId, setEditingStepId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<StepEditDraft>({
    title: '',
    points: 10,
    max_attempts: 3,
    step_html: '',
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

      // Determine teacher role
      if (roleOverride === 'teacher' || pathname.startsWith('/teacher')) {
        setIsTeacher(true);
      } else if (roleOverride === 'student' || roleOverride === 'ta') {
        setIsTeacher(false);
      } else if (profileRes.success && profileRes.data) {
        const role = profileRes.data.role?.toUpperCase();
        setIsTeacher(role === 'TEACHER' || role === 'PLATFORM_ADMIN');
      } else if (assignRes.success && assignRes.data?.course) {
        const courseRole = (assignRes.data.course as Record<string, unknown>).role;
        if (typeof courseRole === 'string' && (courseRole.toUpperCase() === 'TEACHER' || courseRole.toUpperCase() === 'TA')) {
          setIsTeacher(true);
        }
      }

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
    setEditDraft({
      title: step.title || `Step ${step.order}`,
      points: step.points ?? 10,
      max_attempts: step.max_attempts ?? 3,
      step_html: step.step_html || '',
    });
  };

  const handleCancelEditStep = () => {
    setEditingStepId(null);
    setEditError(null);
  };

  const handleSaveStep = async (stepId: number) => {
    try {
      setSavingStepId(stepId);
      setEditError(null);

      const rawHtml = editDraft.step_html.trim();
      const finalHtml = rawHtml.startsWith('<') ? rawHtml : markdownToHtml(rawHtml);

      const res = await updateStep(stepId, {
        title: editDraft.title.trim() || undefined,
        points: Number(editDraft.points) || 10,
        max_attempts: Number(editDraft.max_attempts) || 3,
        step_html: finalHtml,
      });

      if (res.success) {
        setSteps((prev) =>
          prev.map((s) => {
            if (s.id === stepId) {
              return {
                ...s,
                title: editDraft.title.trim(),
                points: Number(editDraft.points) || 10,
                max_attempts: Number(editDraft.max_attempts) || 3,
                step_html: finalHtml,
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
          content: isTestOnly ? 'TEST_RUN' : 'OFFICIAL_SUBMISSION',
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
      <h2 className={styles.stepsSectionTitle}>Steps</h2>

      {/* Steps List */}
      <div className={styles.stepsList}>
        {loading ? (
          <div className={styles.emptyState}>Loading assignment steps...</div>
        ) : steps.length === 0 ? (
          <div className={styles.emptyState}>No steps for this assignment yet.</div>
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

                    {isEditMode && !isEditingThisStep && (
                      <button
                        type="button"
                        className={styles.editStepBtn}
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

                        <div className={styles.editFieldsRow}>
                          <div className={styles.editFieldGroup}>
                            <label htmlFor={`edit-title-${step.id}`}>Step Title</label>
                            <input
                              id={`edit-title-${step.id}`}
                              type="text"
                              value={editDraft.title}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, title: e.target.value }))
                              }
                              placeholder={`Step ${step.order}`}
                            />
                          </div>

                          <div className={styles.editFieldGroupSmall}>
                            <label htmlFor={`edit-pts-${step.id}`}>Points</label>
                            <input
                              id={`edit-pts-${step.id}`}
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

                          <div className={styles.editFieldGroupSmall}>
                            <label htmlFor={`edit-attempts-${step.id}`}>Max Attempts</label>
                            <input
                              id={`edit-attempts-${step.id}`}
                              type="number"
                              min="1"
                              value={editDraft.max_attempts}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  max_attempts: Number(e.target.value),
                                }))
                              }
                            />
                          </div>
                        </div>

                        <div className={styles.editFieldGroup}>
                          <label htmlFor={`edit-html-${step.id}`}>
                            Instructions (Markdown or HTML supported)
                          </label>
                          <textarea
                            id={`edit-html-${step.id}`}
                            rows={8}
                            value={editDraft.step_html}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, step_html: e.target.value }))
                            }
                            placeholder="Type markdown or HTML instructions for students..."
                          />
                        </div>

                        <div className={styles.editFormActions}>
                          <button
                            type="button"
                            className={styles.cancelBtn}
                            onClick={handleCancelEditStep}
                            disabled={savingStepId === step.id}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={styles.saveBtn}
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
                          <div
                            className={styles.stepHtmlContent}
                            dangerouslySetInnerHTML={{
                              __html: step.step_html
                                ? (step.step_html.startsWith('<')
                                    ? step.step_html
                                    : markdownToHtml(step.step_html))
                                : '<p>Complete the instructions and submit your work below.</p>',
                            }}
                          />
                        </div>

                        {/* Step Submissions / Upload Area */}
                        <div className={styles.submissionArea}>
                          <h3 className={styles.submissionAreaTitle}>Submit Solution</h3>

                          {feedbacks[step.id] && (
                            <div
                              className={`${styles.feedbackAlert} ${
                                feedbacks[step.id].success
                                  ? styles.feedbackAlertSuccess
                                  : styles.feedbackAlertError
                              }`}
                              role="alert"
                            >
                              {feedbacks[step.id].message}
                            </div>
                          )}

                          <div className={styles.uploadRow}>
                            <label className={styles.fileInputLabel}>
                              <input
                                type="file"
                                className={styles.fileInputHidden}
                                onChange={(e) =>
                                  handleFileSelect(
                                    step.id,
                                    e.target.files && e.target.files[0] ? e.target.files[0] : null,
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
                                {codeFiles[step.id]
                                  ? codeFiles[step.id]!.name
                                  : 'Choose code file...'}
                              </span>
                            </label>

                            <div className={styles.submissionButtons}>
                              <button
                                type="button"
                                className={styles.testSolutionBtn}
                                onClick={() => handleSubmitStep(step, true)}
                                disabled={
                                  submittingStepId === step.id || !codeFiles[step.id]
                                }
                              >
                                {submittingStepId === step.id ? 'Running...' : 'Run Test'}
                              </button>

                              <button
                                type="button"
                                className={styles.submitSolutionBtn}
                                onClick={() => handleSubmitStep(step, false)}
                                disabled={
                                  submittingStepId === step.id || !codeFiles[step.id]
                                }
                              >
                                {submittingStepId === step.id
                                  ? 'Submitting...'
                                  : 'Submit Solution'}
                              </button>
                            </div>
                          </div>

                          <div className={styles.attemptsInfoRow}>
                            <span>Max attempts: {step.max_attempts ?? 3}</span>
                            {step.points !== undefined && (
                              <span>Worth: {step.points} points</span>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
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
