'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams } from 'next/navigation';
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
import styles from './assignment.module.css';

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

function AssignmentDetailsContent() {
  const params = useParams();
  const assignmentId = params?.id ? Number(params.id) : 1;

  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepDisplayItem[]>([]);
  const [progressInfo, setProgressInfo] = useState<StepProgressInfoDto | null>(null);
  const [loading, setLoading] = useState(true);

  // Role & Teacher Controls State
  const [isTeacher, setIsTeacher] = useState(false);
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
      if (profileRes.success && profileRes.data) {
        const role = profileRes.data.role?.toUpperCase();
        setIsTeacher(role === 'TEACHER' || role === 'PLATFORM_ADMIN');
      } else if (assignRes.success && assignRes.data?.course) {
        const courseRole = (assignRes.data.course as any).role?.toUpperCase();
        if (courseRole === 'TEACHER' || courseRole === 'TA') {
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
    } catch (err) {
      console.error('Failed to load assignment steps:', err);
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleStep = (step: StepDisplayItem) => {
    const isLocked =
      assignment?.stepProgressionMode === 'SEQUENTIAL' &&
      !step.isUnlocked &&
      !isEditMode;

    if (isLocked) return; // Locked steps cannot expand unless in edit mode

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
    } catch (err: any) {
      setEditError(err?.message ?? 'An unexpected error occurred while saving.');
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

  const handleSubmitSolution = async (step: StepDisplayItem) => {
    const file = codeFiles[step.id];
    setSubmittingStepId(step.id);
    setFeedbacks((prev) => {
      const next = { ...prev };
      delete next[step.id];
      return next;
    });

    try {
      const res = await createSubmission(
        {
          step_id: step.id,
          content: file ? undefined : 'Solution submission',
        },
        file || undefined,
      );

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: 'Solution submitted successfully!',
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
    } catch (err: any) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: err?.message ?? 'An unexpected error occurred.',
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
          steps.map((step, index) => {
            const isExpanded = expandedStepIds.has(step.id);
            const isLocked =
              assignment?.stepProgressionMode === 'SEQUENTIAL' &&
              !step.isUnlocked &&
              !isEditMode;

            // Status label & dot styling
            let statusLabel = 'In process';
            let dotClass = styles.statusDotInProgress;
            if (step.isComplete) {
              statusLabel = 'Complete';
              dotClass = styles.statusDotComplete;
            } else if (isLocked) {
              statusLabel = 'Locked';
              dotClass = styles.statusDotLocked;
            } else if (isEditMode && !step.isUnlocked) {
              statusLabel = 'In process';
              dotClass = styles.statusDotInProgress;
            }

            const maxAttempts = step.max_attempts || 3;
            const attemptsLeft = Math.max(0, maxAttempts - (step.attemptsMade || 0));
            const selectedFile = codeFiles[step.id];
            const feedback = feedbacks[step.id];
            const isCurrentlyEditing = editingStepId === step.id;

            return (
              <div
                key={step.id}
                className={`${styles.stepCard} ${isLocked ? styles.stepCardLocked : ''
                  }`}
              >
                {/* Step Header */}
                <div className={styles.stepHeader}>
                  <button
                    type="button"
                    className={styles.stepHeaderToggle}
                    onClick={() => toggleStep(step)}
                    aria-expanded={isExpanded}
                    disabled={isLocked}
                  >
                    <div className={styles.stepHeaderLeft}>
                      <span className={styles.stepOrderTitle}>
                        Step {step.order ?? index + 1}
                      </span>
                      {step.title && step.title !== `Step ${step.order}` && (
                        <span className={styles.stepOptionalTitle}>
                          {step.title}
                        </span>
                      )}
                    </div>
                  </button>

                  <div className={styles.stepHeaderRight}>
                    {isTeacher && isEditMode && (
                      <button
                        type="button"
                        className={`${styles.stepEditBtn} ${isCurrentlyEditing ? styles.stepEditBtnActive : ''
                          }`}
                        onClick={() => {
                          if (isCurrentlyEditing) {
                            handleCancelEditStep();
                          } else {
                            handleStartEditStep(step);
                          }
                        }}
                        title={
                          isCurrentlyEditing ? 'Cancel editing' : 'Edit step'
                        }
                      >
                        {isCurrentlyEditing ? (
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
                            <circle cx="12" cy="12" r="10" />
                            <line x1="15" y1="9" x2="9" y2="15" />
                            <line x1="9" y1="9" x2="15" y2="15" />
                          </svg>
                        ) : (
                          <svg
                            width="13"
                            height="13"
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
                        )}
                        <span>{isCurrentlyEditing ? 'Cancel' : 'Edit'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className={styles.stepStatusBtn}
                      onClick={() => toggleStep(step)}
                      disabled={isLocked}
                      aria-label={`${statusLabel} - Step ${step.order ?? index + 1}`}
                    >
                      <span
                        className={`${styles.statusDot} ${dotClass}`}
                        aria-hidden="true"
                      />
                      <span className={styles.statusText}>{statusLabel}</span>
                    </button>
                  </div>
                </div>

                {/* Expanded Step Body */}
                {isExpanded && !isLocked && (
                  isCurrentlyEditing ? (
                    <div className={styles.stepEditForm}>
                      <div className={styles.editFormGrid}>
                        <div className={styles.editFieldGroup}>
                          <label className={styles.editLabel}>Step Title</label>
                          <input
                            type="text"
                            className={styles.editInput}
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                title: e.target.value,
                              }))
                            }
                            placeholder={`Step ${step.order}`}
                          />
                        </div>

                        <div className={styles.editFieldGroup}>
                          <label className={styles.editLabel}>Points</label>
                          <input
                            type="number"
                            min="0"
                            className={styles.editInput}
                            value={editDraft.points}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                points: Math.max(0, parseInt(e.target.value) || 0),
                              }))
                            }
                          />
                        </div>

                        <div className={styles.editFieldGroup}>
                          <label className={styles.editLabel}>Max Attempts</label>
                          <input
                            type="number"
                            min="1"
                            className={styles.editInput}
                            value={editDraft.max_attempts}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                max_attempts: Math.max(
                                  1,
                                  parseInt(e.target.value) || 1,
                                ),
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className={styles.editDirectionsGroup}>
                        <div className={styles.editDirectionsHeader}>
                          <label className={styles.editLabel}>
                            Directions (HTML or Markdown)
                          </label>
                          <span className={styles.directionsFormatHint}>
                            Markdown & HTML tags supported
                          </span>
                        </div>
                        <textarea
                          className={styles.editTextarea}
                          value={editDraft.step_html}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              step_html: e.target.value,
                            }))
                          }
                          placeholder="Enter instructions, code blocks, or HTML directions for this step..."
                          rows={7}
                        />
                      </div>

                      {editError && (
                        <div className={styles.editErrorText}>{editError}</div>
                      )}

                      <div className={styles.editActionsRow}>
                        <button
                          type="button"
                          className={styles.saveStepBtn}
                          onClick={() => handleSaveStep(step.id)}
                          disabled={savingStepId === step.id}
                        >
                          {savingStepId === step.id
                            ? 'Saving...'
                            : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          className={styles.cancelStepBtn}
                          onClick={handleCancelEditStep}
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
                            <circle cx="12" cy="12" r="10" />
                            <line x1="15" y1="9" x2="9" y2="15" />
                            <line x1="9" y1="9" x2="15" y2="15" />
                          </svg>
                          <span>Cancel</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.stepBody}>
                      {/* Instructions Box */}
                      <div className={styles.instructionsContainer}>
                        {step.step_html ? (
                          <div
                            dangerouslySetInnerHTML={{ __html: step.step_html }}
                          />
                        ) : (
                          <div className={styles.instructionsPlaceholder}>
                            No directions provided for this step.
                          </div>
                        )}
                      </div>

                      {/* Code Upload Box on Right */}
                      <div className={styles.uploadCodeWrapper}>
                        <div className={styles.uploadCodeBox}>
                          <label className={styles.uploadButton}>
                            Upload File
                            <input
                              type="file"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const f = e.target.files?.[0] || null;
                                handleFileSelect(step.id, f);
                              }}
                            />
                          </label>

                          {selectedFile && (
                            <div className={styles.fileChosen}>
                              <span>{selectedFile.name}</span>
                              <button
                                type="button"
                                className={styles.clearFileBtn}
                                onClick={() => handleFileSelect(step.id, null)}
                                title="Remove file"
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Submissions & Submit Solution */}
                      <div className={styles.submissionSection}>
                        <span className={styles.submissionsLeftText}>
                          {attemptsLeft}/{maxAttempts} submissions left
                        </span>
                        <button
                          type="button"
                          className={styles.submitSolutionButton}
                          onClick={() => handleSubmitSolution(step)}
                          disabled={submittingStepId === step.id}
                        >
                          {submittingStepId === step.id
                            ? 'Submitting...'
                            : 'Submit solution'}
                        </button>

                        {feedback && (
                          <div
                            className={`${styles.submissionFeedback} ${feedback.success
                                ? styles.feedbackSuccess
                                : styles.feedbackError
                              }`}
                          >
                            {feedback.message}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function AssignmentDetailsPage() {
  return (
    <Suspense fallback={null}>
      <AssignmentDetailsContent />
    </Suspense>
  );
}

