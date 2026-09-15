'use client';

import React, { useState, useEffect, useRef } from 'react';
import styles from './CreateAssignmentModal.module.css';
import {
  createAssignment,
  updateAssignment,
  getAssignmentById,
} from '@/lib/api/assignments.api';
import {
  createStep,
  updateStep,
  deleteStep,
  getSteps,
} from '@/lib/api/steps.api';
import { getGradingTypes } from '@/lib/api/grading-type.api';
import { getSubmissionTypes } from '@/lib/api/submission-type.api';
import type { GradingTypeResponseDto } from '@/lib/api/grading-type.api';
import type { SubmissionTypeResponseDto } from '@/lib/api/submission-type.api';

interface StepFormItem {
  id: string;
  stepId?: number; // Present for existing steps during edit
  title: string;
  questionType: 'Coding' | 'Written';
  directionsType: 'HTML' | 'Written';
  directionsFile: File | null;
  directionsContent: string;
  writtenDirections: string;
  points: number;
  maxAttempts: number;
}

interface CreateAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  assignmentId?: number | null;
  onAssignmentCreated?: () => void;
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

  // Headers (# H1 to ###### H6)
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

  // Paragraphs for blocks of text not inside specific tags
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

function toDatetimeLocalString(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

function createDefaultStep(stepNumber: number): StepFormItem {
  return {
    id: `step-${Date.now()}-${stepNumber}`,
    title: '',
    questionType: 'Coding',
    directionsType: 'HTML',
    directionsFile: null,
    directionsContent: '',
    writtenDirections: '',
    points: 10,
    maxAttempts: 3,
  };
}

export function CreateAssignmentModal({
  isOpen,
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: CreateAssignmentModalProps) {
  const isEditMode = Boolean(assignmentId);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [visableToStudents, setVisableToStudents] = useState(false);
  const [stepProgressionMode, setStepProgressionMode] = useState<'FREE' | 'SEQUENTIAL'>('FREE');
  const [steps, setSteps] = useState<StepFormItem[]>([createDefaultStep(1)]);
  const [initialStepIds, setInitialStepIds] = useState<number[]>([]);

  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [gradingTypes, setGradingTypes] = useState<GradingTypeResponseDto[]>([]);
  const [submissionTypes, setSubmissionTypes] = useState<SubmissionTypeResponseDto[]>([]);

  const dateInputRef = useRef<HTMLInputElement>(null);

  // Fetch grading and submission types once
  useEffect(() => {
    async function loadTypes() {
      try {
        const [gRes, sRes] = await Promise.all([
          getGradingTypes(),
          getSubmissionTypes(),
        ]);
        if (gRes.success && gRes.data) {
          setGradingTypes(gRes.data);
        }
        if (sRes.success && sRes.data) {
          setSubmissionTypes(sRes.data);
        }
      } catch {
        // Fallbacks will be used if types cannot be fetched
      }
    }
    if (isOpen) {
      loadTypes();
    }
  }, [isOpen]);

  // Load existing assignment data if in edit mode, or reset if in create mode
  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage(null);
    setIsSubmitting(false);

    if (assignmentId) {
      setIsLoadingDetails(true);
      async function loadAssignmentForEdit() {
        try {
          const [assignRes, stepsRes] = await Promise.all([
            getAssignmentById(assignmentId as number),
            getSteps(assignmentId as number),
          ]);

          if (assignRes.success && assignRes.data) {
            setTitle(assignRes.data.title || '');
            setDescription('');
            setDueDate(toDatetimeLocalString(assignRes.data.due_date));
            setVisableToStudents(assignRes.data.visableToStudents ?? false);
            setStepProgressionMode(assignRes.data.stepProgressionMode ?? 'FREE');
          }

          if (stepsRes.success && stepsRes.data && stepsRes.data.length > 0) {
            setInitialStepIds(stepsRes.data.map((s) => s.id));
            const loadedSteps: StepFormItem[] = stepsRes.data.map((s, idx) => {
              const hasHtml = Boolean(s.step_html);
              return {
                id: `step-${s.id}`,
                stepId: s.id,
                title: ((s as unknown as Record<string, unknown>).title as string | undefined) || `Step ${s.order || idx + 1}`,
                questionType: s.submissionType?.type === 'FILE' ? 'Coding' : 'Written',
                directionsType: hasHtml ? 'Written' : 'HTML',
                directionsFile: null,
                directionsContent: s.step_html || '',
                writtenDirections: s.step_html || '',
                points: s.points ?? 10,
                maxAttempts: s.max_attempts ?? 3,
              };
            });
            setSteps(loadedSteps);
          } else {
            setInitialStepIds([]);
            setSteps([createDefaultStep(1)]);
          }
        } catch {
          setErrorMessage('Failed to load assignment details for editing.');
        } finally {
          setIsLoadingDetails(false);
        }
      }
      loadAssignmentForEdit();
    } else {
      // Create mode: reset form
      setTitle('');
      setDescription('');
      setDueDate('');
      setVisableToStudents(false);
      setStepProgressionMode('FREE');
      setSteps([createDefaultStep(1)]);
      setInitialStepIds([]);
      setIsLoadingDetails(false);
    }
  }, [isOpen, assignmentId]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleAddStep = () => {
    setSteps((prev) => [...prev, createDefaultStep(prev.length + 1)]);
  };

  const handleRemoveStep = (indexToRemove: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleStepChange = <K extends keyof StepFormItem>(
    index: number,
    field: K,
    value: StepFormItem[K],
  ) => {
    setSteps((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleFileUpload = async (index: number, file: File | null) => {
    if (!file) {
      handleStepChange(index, 'directionsFile', null);
      handleStepChange(index, 'directionsContent', '');
      return;
    }

    try {
      const content = await file.text();
      handleStepChange(index, 'directionsFile', file);
      handleStepChange(index, 'directionsContent', content);
    } catch {
      setErrorMessage('Failed to read uploaded HTML file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Assignment Name is required.');
      return;
    }

    setIsSubmitting(true);

    try {
      const fileSubmissionType = submissionTypes.find((t) => t.type === 'FILE')?.id ?? 2;
      const textSubmissionType = submissionTypes.find((t) => t.type === 'TEXT')?.id ?? 1;
      const checkoffGradingType = gradingTypes.find((t) => t.type === 'CHECKOFF')?.id ?? 1;

      if (isEditMode && assignmentId) {
        // ==========================================
        // EDIT MODE: Update Assignment & Steps
        // ==========================================
        const updateRes = await updateAssignment(assignmentId, {
          title: trimmedTitle,
          course_id: courseId,
          due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
          visableToStudents,
          step_progression_mode: stepProgressionMode,
        });

        if (!updateRes.success) {
          setErrorMessage(updateRes.error?.message ?? 'Failed to update assignment.');
          setIsSubmitting(false);
          return;
        }

        // Delete any steps that were removed in the UI
        const currentStepIds = steps
          .map((s) => s.stepId)
          .filter((id): id is number => typeof id === 'number');
        const deletedStepIds = initialStepIds.filter((id) => !currentStepIds.includes(id));
        for (const delId of deletedStepIds) {
          try {
            await deleteStep(delId);
          } catch (err) {
            console.warn(`Failed to delete step ${delId}`, err);
          }
        }

        // Update existing steps or create new steps
        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          const stepTitle = step.title.trim() || `Step ${i + 1}`;

          let stepHtml = '';
          if (step.directionsType === 'HTML' && step.directionsContent) {
            stepHtml = step.directionsContent;
          } else if (step.directionsType === 'Written' && step.writtenDirections.trim()) {
            stepHtml = markdownToHtml(step.writtenDirections.trim());
          } else {
            stepHtml = `<p>Directions for Step ${i + 1}</p>`;
          }

          const submissionTypeId =
            step.questionType === 'Coding' ? fileSubmissionType : textSubmissionType;

          if (step.stepId) {
            // Update existing step
            await updateStep(step.stepId, {
              title: stepTitle,
              order: i + 1,
              points: Number(step.points) || 10,
              max_attempts: Number(step.maxAttempts) || 3,
              step_html: stepHtml,
              submission_type_id: submissionTypeId,
              grading_type_id: checkoffGradingType,
            });
          } else {
            // Create newly added step
            await createStep({
              assignment_id: assignmentId,
              title: stepTitle,
              order: i + 1,
              points: Number(step.points) || 10,
              max_attempts: Number(step.maxAttempts) || 3,
              step_html: stepHtml,
              submission_type_id: submissionTypeId,
              grading_type_id: checkoffGradingType,
              completion_criterion: 'MANUAL_CHECKOFF',
            });
          }
        }
      } else {
        // ==========================================
        // CREATE MODE: Create Assignment & Steps
        // ==========================================
        const createRes = await createAssignment({
          title: trimmedTitle,
          course_id: courseId,
          due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
          visableToStudents,
          step_progression_mode: stepProgressionMode,
        });

        if (!createRes.success || !createRes.data) {
          setErrorMessage(createRes.error?.message ?? 'Failed to create assignment.');
          setIsSubmitting(false);
          return;
        }

        const newAssignmentId = createRes.data.id;

        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          const stepTitle = step.title.trim() || `Step ${i + 1}`;

          let stepHtml = '';
          if (step.directionsType === 'HTML' && step.directionsContent) {
            stepHtml = step.directionsContent;
          } else if (step.directionsType === 'Written' && step.writtenDirections.trim()) {
            stepHtml = markdownToHtml(step.writtenDirections.trim());
          } else {
            stepHtml = `<p>Directions for Step ${i + 1}</p>`;
          }

          const submissionTypeId =
            step.questionType === 'Coding' ? fileSubmissionType : textSubmissionType;

          const stepRes = await createStep({
            assignment_id: newAssignmentId,
            title: stepTitle,
            order: i + 1,
            points: Number(step.points) || 10,
            max_attempts: Number(step.maxAttempts) || 3,
            step_html: stepHtml,
            submission_type_id: submissionTypeId,
            grading_type_id: checkoffGradingType,
            completion_criterion: 'MANUAL_CHECKOFF',
          });

          if (!stepRes.success) {
            console.warn(`Step ${i + 1} creation warning:`, stepRes.error);
          }
        }
      }

      onAssignmentCreated?.();
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message ?? 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDueDateDisplay = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-assignment-title"
    >
      <div className={styles.modalContainer}>
        {/* Close Button */}
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close dialog"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {isLoadingDetails ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--color-subtext)' }}>
            Loading assignment details...
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Header row: Assignment Name with underline */}
            <div className={styles.titleRow}>
              <div className={styles.titleInputWrapper}>
                <input
                  id="modal-assignment-title"
                  type="text"
                  className={styles.titleInput}
                  placeholder="Assignment Name"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className={styles.titleLine} />
            </div>

            {/* Description Box */}
            <textarea
              className={styles.descriptionBox}
              placeholder="Description..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />

            {/* Due Date Section */}
            <div className={styles.dueDateSection}>
              <span className={styles.sectionLabel}>Due Date:</span>
              <div className={styles.dueDateControls}>
                <button
                  type="button"
                  className={styles.tealButton}
                  onClick={() => {
                    if (dateInputRef.current) {
                      if (typeof dateInputRef.current.showPicker === 'function') {
                        dateInputRef.current.showPicker();
                      } else {
                        dateInputRef.current.focus();
                      }
                    }
                  }}
                >
                  Pick Date:
                </button>

                <input
                  ref={dateInputRef}
                  type="datetime-local"
                  className={styles.hiddenDateInput}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />

                {dueDate && (
                  <div className={styles.dateDisplay}>
                    <span>{formatDueDateDisplay(dueDate)}</span>
                    <button
                      type="button"
                      className={styles.clearDateButton}
                      onClick={() => setDueDate('')}
                      title="Clear date"
                      aria-label="Clear due date"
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
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Steps List */}
            <div className={styles.stepsContainer}>
              {steps.map((step, index) => (
                <div key={step.id} className={styles.stepCard}>
                  {/* Step Header */}
                  <div className={styles.stepHeaderRow}>
                    <h3 className={styles.stepTitle}>Step {index + 1}</h3>
                    {steps.length > 1 && (
                      <button
                        type="button"
                        className={styles.removeStepButton}
                        onClick={() => handleRemoveStep(index)}
                      >
                        Remove step
                      </button>
                    )}
                  </div>

                  {/* Optional title input */}
                  <input
                    type="text"
                    className={styles.optionalTitleInput}
                    placeholder="Optional title..."
                    value={step.title}
                    onChange={(e) => handleStepChange(index, 'title', e.target.value)}
                  />

                  {/* Question type dropdown */}
                  <div className={styles.questionTypeSection}>
                    <span className={styles.sectionLabel}>Question type:</span>
                    <select
                      className={styles.dropdownSelect}
                      value={step.questionType}
                      onChange={(e) =>
                        handleStepChange(index, 'questionType', e.target.value as 'Coding' | 'Written')
                      }
                    >
                      <option value="Coding">Coding</option>
                      <option value="Written">Written</option>
                    </select>
                  </div>

                  {/* Directions radio choices */}
                  <div className={styles.directionsRadioGroup}>
                    <label className={styles.radioLabel}>
                      <input
                        type="radio"
                        name={`directionsType-${step.id}`}
                        className={styles.radioInput}
                        checked={step.directionsType === 'HTML'}
                        onChange={() => {
                          handleStepChange(index, 'directionsType', 'HTML');
                          handleStepChange(index, 'directionsFile', null);
                          handleStepChange(index, 'directionsContent', '');
                        }}
                      />
                      HTML embedded directions
                    </label>

                    <label className={styles.radioLabel}>
                      <input
                        type="radio"
                        name={`directionsType-${step.id}`}
                        className={styles.radioInput}
                        checked={step.directionsType === 'Written'}
                        onChange={() => handleStepChange(index, 'directionsType', 'Written')}
                      />
                      Written directions
                    </label>
                  </div>

                  {/* File Upload for HTML Directions */}
                  {step.directionsType === 'HTML' ? (
                    <div className={styles.fileUploadWrapper}>
                      <label className={styles.tealButton} style={{ cursor: 'pointer' }}>
                        File upload
                        <input
                          type="file"
                          accept=".html,.htm"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            handleFileUpload(index, file);
                          }}
                        />
                      </label>
                      <span className={styles.fileSubtext}>*html file only</span>

                      {step.directionsFile && (
                        <div className={styles.fileChosenDisplay}>
                          <span>{step.directionsFile.name}</span>
                          <button
                            type="button"
                            className={styles.clearDateButton}
                            onClick={() => handleFileUpload(index, null)}
                            title="Remove file"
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
                            >
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <textarea
                      className={styles.writtenDirectionsBox}
                      placeholder="Enter written directions for this step (markdown supported)..."
                      value={step.writtenDirections}
                      onChange={(e) =>
                        handleStepChange(index, 'writtenDirections', e.target.value)
                      }
                      rows={4}
                    />
                  )}

                  {/* Step Settings (Points & Max Attempts) */}
                  <div className={styles.stepSettingsRow}>
                    <label className={styles.settingItem}>
                      <span>Points:</span>
                      <input
                        type="number"
                        min="0"
                        className={styles.numberInput}
                        value={step.points}
                        onChange={(e) =>
                          handleStepChange(index, 'points', Math.max(0, parseInt(e.target.value, 10) || 0))
                        }
                        required
                      />
                    </label>

                    <label className={styles.settingItem}>
                      <span>Max Attempts:</span>
                      <input
                        type="number"
                        min="1"
                        className={styles.numberInput}
                        value={step.maxAttempts}
                        onChange={(e) =>
                          handleStepChange(index, 'maxAttempts', Math.max(1, parseInt(e.target.value, 10) || 1))
                        }
                        required
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Step link */}
            <button type="button" className={styles.addStepLink} onClick={handleAddStep}>
              Add Step
            </button>

            {/* Additional Options */}
            <div className={styles.optionsSection}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={visableToStudents}
                  onChange={(e) => setVisableToStudents(e.target.checked)}
                />
                Publish to students immediately
              </label>

              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={stepProgressionMode === 'SEQUENTIAL'}
                  onChange={(e) =>
                    setStepProgressionMode(e.target.checked ? 'SEQUENTIAL' : 'FREE')
                  }
                />
                Require sequential step progression
              </label>
            </div>

            {/* Error Message */}
            {errorMessage && <div className={styles.errorMessage}>{errorMessage}</div>}

            {/* Modal Actions */}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.createButton}
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? isEditMode
                    ? 'Saving...'
                    : 'Creating...'
                  : isEditMode
                  ? 'Save Changes'
                  : 'Create Assignment'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
