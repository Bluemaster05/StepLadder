'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import type {
  LabStepConfigOptionDto,
  LabStepCourseOptionDto,
  LabStepOptionDto,
  SavedLabToStepDto,
} from '@/lib/api/labs.api';
import styles from './playground.module.css';

export type SaveToStepTargetMode = 'existing' | 'new';
export type SaveToStepConfigMode = 'new' | 'existing';
type AssignmentOption = LabStepCourseOptionDto['assignments'][number];

export interface SaveToStepForm {
  loading: boolean;
  loadError: string | null;
  labName: string;
  labPoints: number;
  hasBuildCommand: boolean;
  graderName: string;
  hasGrader: boolean;
  courses: LabStepCourseOptionDto[];
  configs: LabStepConfigOptionDto[];

  targetMode: SaveToStepTargetMode;
  onTargetModeChange: (mode: SaveToStepTargetMode) => void;
  course: LabStepCourseOptionDto | null;
  onCourseChange: (id: number) => void;
  assignment: AssignmentOption | null;
  onAssignmentChange: (id: number) => void;
  step: LabStepOptionDto | null;
  onStepChange: (id: number) => void;
  stepTitle: string;
  onStepTitleChange: (value: string) => void;
  usePoints: boolean;
  onUsePointsChange: (value: boolean) => void;

  configMode: SaveToStepConfigMode;
  onConfigModeChange: (mode: SaveToStepConfigMode) => void;
  configName: string;
  onConfigNameChange: (value: string) => void;
  config: LabStepConfigOptionDto | null;
  onConfigChange: (id: number) => void;
  updateConfig: boolean;
  onUpdateConfigChange: (value: boolean) => void;

  canSubmit: boolean;
  onSubmit: () => void;
  saving: boolean;
  error: string | null;
  saved: SavedLabToStepDto | null;
}

export interface SaveToStepModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: SaveToStepForm;
  /** Where the saved step can be seen. */
  assignmentHref: (courseId: number, assignmentId: number) => string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function stepLabel(step: LabStepOptionDto): string {
  const how = step.autograded ? `autograded${step.configName ? `, ${step.configName}` : ''}` : 'not autograded';
  return `${step.order}. ${step.title} (${step.isDraft ? 'draft, ' : ''}${how})`;
}

function configLabel(config: LabStepConfigOptionDto): string {
  const notes = [
    config.isLabSource && 'this lab started from it',
    config.differences.length === 0 ? 'same as the lab' : plural(config.differences.length, 'difference'),
  ].filter(Boolean);
  return `${config.name} (${notes.join(', ')})`;
}

/**
 * "Save config and grader to a step": pick the step (an existing one, or a new draft), then
 * the config it grades with (a new one from the lab's settings, or an existing one). Each
 * choice says what it will change before anything is saved.
 */
export function SaveToStepModal({ isOpen, onClose, form, assignmentHref }: SaveToStepModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !form.saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, form.saving, onClose]);

  if (!isOpen) return null;

  const hasSteps = form.courses.some((c) => c.assignments.some((a) => a.steps.length > 0));
  const hasAssignments = form.courses.some((c) => c.assignments.length > 0);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !form.saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-to-step-title"
    >
      <form
        className={`${modalStyles.modalContainer} ${styles.saveToStepModal}`}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSubmit();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="save-to-step-title" className={modalStyles.modalTitle}>
            Save config and grader to a step
          </h2>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={form.saving}
          >
            <svg
              width="20"
              height="20"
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

        {form.saved ? (
          <SavedBody saved={form.saved} assignmentHref={assignmentHref} onClose={onClose} />
        ) : form.loading ? (
          <p className={modalStyles.modalSubtext}>Loading your courses and configs...</p>
        ) : form.loadError ? (
          <p className={`${modalStyles.modalSubtext} ${styles.resultError}`} role="alert">
            {form.loadError}
          </p>
        ) : !hasAssignments ? (
          <p className={modalStyles.modalSubtext}>
            You don&apos;t teach a course with an assignment yet. Make an assignment first, then save to one of its
            steps.
          </p>
        ) : (
          <>
            <div className={modalStyles.modalBody}>
              <p className={configStyles.hint}>
                The step gets a copy of <strong>{form.graderName}</strong>
                {form.hasBuildCommand ? ', the build command' : ''} and the config you pick below. Changing the lab later
                doesn&apos;t change the step.
              </p>

              <fieldset className={`${configStyles.fieldset} ${styles.saveToStepSection}`}>
                <legend className={styles.saveToStepLegend}>1. Which step?</legend>
                <div className={styles.kindChoice}>
                  <label className={configStyles.radioOption}>
                    <input
                      type="radio"
                      name="saveTarget"
                      checked={form.targetMode === 'existing'}
                      onChange={() => form.onTargetModeChange('existing')}
                      disabled={!hasSteps}
                    />
                    An existing step
                  </label>
                  <label className={configStyles.radioOption}>
                    <input
                      type="radio"
                      name="saveTarget"
                      checked={form.targetMode === 'new'}
                      onChange={() => form.onTargetModeChange('new')}
                    />
                    A new draft step
                  </label>
                </div>

                <div className={styles.saveToStepPickers}>
                  <label className={configStyles.field}>
                    <span className={configStyles.label}>Course</span>
                    <select
                      className={configStyles.select}
                      value={form.course?.id ?? ''}
                      onChange={(e) => form.onCourseChange(Number(e.target.value))}
                    >
                      {form.courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={configStyles.field}>
                    <span className={configStyles.label}>Assignment</span>
                    <select
                      className={configStyles.select}
                      value={form.assignment?.id ?? ''}
                      onChange={(e) => form.onAssignmentChange(Number(e.target.value))}
                      disabled={!form.course?.assignments.length}
                    >
                      {form.course?.assignments.length === 0 && <option value="">No assignments</option>}
                      {form.course?.assignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {form.targetMode === 'existing' ? (
                  <ExistingStepFields form={form} />
                ) : (
                  <label className={configStyles.field}>
                    <span className={configStyles.label}>Step title</span>
                    <input
                      className={configStyles.input}
                      value={form.stepTitle}
                      onChange={(e) => form.onStepTitleChange(e.target.value)}
                      placeholder={form.labName}
                      maxLength={255}
                    />
                    <span className={configStyles.hint}>
                      Added at the end of the assignment as a draft worth {plural(form.labPoints, 'point')}. Students
                      don&apos;t see it until you publish it.
                    </span>
                  </label>
                )}
              </fieldset>

              <fieldset className={`${configStyles.fieldset} ${styles.saveToStepSection}`}>
                <legend className={styles.saveToStepLegend}>2. Which config does it grade with?</legend>
                <div className={styles.saveToStepRadios}>
                  <label className={configStyles.radioOption}>
                    <input
                      type="radio"
                      name="saveConfig"
                      checked={form.configMode === 'new'}
                      onChange={() => form.onConfigModeChange('new')}
                    />
                    A new config from the lab&apos;s settings
                  </label>
                  {form.configMode === 'new' && (
                    <label className={`${configStyles.field} ${configStyles.checkboxNested}`}>
                      <span className={configStyles.label}>Config name</span>
                      <input
                        className={configStyles.input}
                        value={form.configName}
                        onChange={(e) => form.onConfigNameChange(e.target.value)}
                        maxLength={80}
                      />
                    </label>
                  )}
                  <label className={configStyles.radioOption}>
                    <input
                      type="radio"
                      name="saveConfig"
                      checked={form.configMode === 'existing'}
                      onChange={() => form.onConfigModeChange('existing')}
                    />
                    An existing config
                  </label>
                  {form.configMode === 'existing' && <ExistingConfigFields form={form} />}
                </div>
              </fieldset>

              {form.error && (
                <p className={`${modalStyles.modalSubtext} ${styles.resultError}`} role="alert">
                  {form.error}
                </p>
              )}
            </div>

            <div className={modalStyles.modalActions}>
              <button type="button" className={modalStyles.cancelButton} onClick={onClose} disabled={form.saving}>
                Cancel
              </button>
              <button type="submit" className={modalStyles.publishButton} disabled={!form.canSubmit}>
                {form.saving ? 'Saving...' : form.targetMode === 'new' ? 'Create draft step' : 'Save to step'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

/** Picking an existing step, and what saving will change on it. */
function ExistingStepFields({ form }: { form: SaveToStepForm }) {
  const step = form.step;
  return (
    <>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Step</span>
        <select
          className={configStyles.select}
          value={step?.id ?? ''}
          onChange={(e) => form.onStepChange(Number(e.target.value))}
          disabled={!form.assignment?.steps.length}
        >
          {form.assignment?.steps.length === 0 && <option value="">No steps in this assignment</option>}
          {form.assignment?.steps.map((s) => (
            <option key={s.id} value={s.id}>
              {stepLabel(s)}
            </option>
          ))}
        </select>
      </label>
      {step && (
        <>
          <ul className={styles.saveToStepNotes}>
            {!step.autograded && <li>It becomes an autograded step.</li>}
            {step.hasGrader && <li>Its current grader zip is replaced.</li>}
            {step.submissionCount > 0 && (
              <li>
                {plural(step.submissionCount, 'student has', 'students have')} submitted to it. Their grades stay as
                they are; new submissions use the new grader. You can re-grade them from Grading runs.
              </li>
            )}
          </ul>
          {step.points !== form.labPoints && (
            <label className={configStyles.checkboxOption}>
              <input
                type="checkbox"
                checked={form.usePoints}
                onChange={(e) => form.onUsePointsChange(e.target.checked)}
              />
              Change its points from {step.points} to the lab&apos;s {form.labPoints}
            </label>
          )}
        </>
      )}
    </>
  );
}

/** Picking an existing config: does it grade like the lab, and may it be updated to? */
function ExistingConfigFields({ form }: { form: SaveToStepForm }) {
  const config = form.config;
  // The step being saved to doesn't count as another step
  const savingToUser = form.targetMode === 'existing' && !!config && form.step?.configId === config.id;
  const others = config ? Math.max(0, config.stepCount - (savingToUser ? 1 : 0)) : 0;
  return (
    <div className={configStyles.checkboxNested}>
      <label className={configStyles.field}>
        <span className={configStyles.label}>Config</span>
        <select
          className={configStyles.select}
          value={config?.id ?? ''}
          onChange={(e) => form.onConfigChange(Number(e.target.value))}
        >
          {form.configs.map((c) => (
            <option key={c.id} value={c.id}>
              {configLabel(c)}
            </option>
          ))}
        </select>
      </label>
      {config &&
        (config.differences.length === 0 ? (
          <p className={configStyles.hint}>It has the same settings as the lab, so the step grades the way you tested.</p>
        ) : (
          <div className={`${configStyles.callout} ${configStyles.calloutWarning} ${styles.saveToStepCallout}`}>
            <span className={configStyles.calloutTitle}>It grades differently from the lab</span>
            Different: {config.differences.join(', ')}.
            {config.canEdit ? (
              <>
                <label className={`${configStyles.checkboxOption} ${styles.saveToStepUpdate}`}>
                  <input
                    type="checkbox"
                    checked={form.updateConfig}
                    onChange={(e) => form.onUpdateConfigChange(e.target.checked)}
                  />
                  Update {config.name} with the lab&apos;s settings
                </label>
                <span className={`${configStyles.hint} ${configStyles.checkboxHint}`}>
                  {others > 0
                    ? `${plural(others, 'other step uses', 'other steps use')} it and will grade with these settings too.`
                    : 'No other step uses it.'}
                </span>
                {!form.updateConfig && (
                  <span className={configStyles.hint}>
                    Left as it is, the step grades with {config.name}&apos;s settings, not the ones you tested.
                  </span>
                )}
              </>
            ) : (
              <span className={configStyles.hint}>
                {config.isSystemDefault
                  ? ' Only admins can change the app default.'
                  : " You can't change this config."}{' '}
                The step grades with its settings, not the ones you tested. To keep the lab&apos;s settings, use a new
                config.
              </span>
            )}
          </div>
        ))}
    </div>
  );
}

function SavedBody({
  saved,
  assignmentHref,
  onClose,
}: {
  saved: SavedLabToStepDto;
  assignmentHref: SaveToStepModalProps['assignmentHref'];
  onClose: () => void;
}) {
  return (
    <>
      <div className={modalStyles.modalBody} role="status">
        <p className={modalStyles.modalText}>
          {saved.created ? 'Created the draft step ' : 'Saved to '}
          <strong>{saved.stepTitle}</strong>, grading with <strong>{saved.configName}</strong>.
        </p>
        <p className={configStyles.hint}>
          Its grader image builds in the background.
          {saved.created && ' Publish the step from the assignment when it is ready.'}
        </p>
      </div>
      <div className={modalStyles.modalActions}>
        <button type="button" className={modalStyles.cancelButton} onClick={onClose}>
          Close
        </button>
        <Link href={assignmentHref(saved.courseId, saved.assignmentId)} className={modalStyles.publishButton}>
          Open the assignment
        </Link>
      </div>
    </>
  );
}
