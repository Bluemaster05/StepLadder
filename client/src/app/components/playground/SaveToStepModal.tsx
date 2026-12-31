'use client';

import { SaveToStepSkeleton } from './SaveToStepSkeleton';
import { useEffect } from 'react';
import { AppLink } from '@/app/components/app-link';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { SearchableSelect } from '@/app/components/searchable-select';
import type {
  LabStepAssignmentOptionDto,
  LabStepConfigOptionDto,
  LabStepCourseOptionDto,
  LabStepOptionDto,
  SavedLabToStepDto,
} from '@/lib/api/labs.api';
import { plural } from './types';
import styles from './playground.module.css';

export type SaveToStepTargetMode = 'existing' | 'new';
export type SaveToStepConfigMode = 'new' | 'existing';

export interface SaveToStepForm {
  loading: boolean;
  loadError: string | null;
  labName: string;
  labPoints: number;
  hasBuildCommand: boolean;
  graderName: string;
  hasGrader: boolean;
  /** The lab's grader and settings have passed the grader check. */
  hasPassedCheck: boolean;
  courses: LabStepCourseOptionDto[];
  configs: LabStepConfigOptionDto[];
  /** The picked course's assignments; null while they load */
  assignments: LabStepAssignmentOptionDto[] | null;
  /** The picked assignment's steps; null while they load */
  steps: LabStepOptionDto[] | null;
  /** Any of the courses has a step to save to */
  hasSteps: boolean;

  targetMode: SaveToStepTargetMode;
  onTargetModeChange: (mode: SaveToStepTargetMode) => void;
  course: LabStepCourseOptionDto | null;
  onCourseChange: (id: number) => void;
  assignment: LabStepAssignmentOptionDto | null;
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

  /** The step will run student code in the grader's container. */
  singleContainer: boolean;
  onSingleContainerChange: (value: boolean) => void;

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
          <SaveToStepSkeleton />
        ) : form.loadError ? (
          <p className={`${modalStyles.modalSubtext} ${styles.resultError}`} role="alert">
            {form.loadError}
          </p>
        ) : form.courses.length === 0 ? (
          <p className={modalStyles.modalSubtext}>
            No courses found. Create a course and an assignment first.
          </p>
        ) : (
          <>
            <div className={modalStyles.modalBody}>
              <p className={configStyles.hint}>
                Copies <strong>{form.graderName}</strong>
                {form.hasBuildCommand ? ', the build command,' : ''} and the selected config to the step. Future lab
                edits won&apos;t affect the step.
              </p>

              <fieldset className={`${configStyles.fieldset} ${styles.saveToStepSection}`}>
                <legend className={styles.saveToStepLegend}>1. Target step</legend>
                <div className={styles.kindChoice}>
                  <label className={configStyles.radioOption}>
                    <input
                      type="radio"
                      name="saveTarget"
                      checked={form.targetMode === 'existing'}
                      onChange={() => form.onTargetModeChange('existing')}
                      disabled={!form.hasSteps}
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
                  <div className={configStyles.field}>
                    <label htmlFor="save-course" className={configStyles.label}>
                      Course
                    </label>
                    <SearchableSelect
                      id="save-course"
                      inputClassName={configStyles.input}
                      placeholder="Search courses"
                      value={String(form.course?.id ?? '')}
                      options={form.courses.map((c) => ({ value: String(c.id), label: c.title }))}
                      emptyText="No courses match"
                      onChange={(id) => form.onCourseChange(Number(id))}
                    />
                  </div>
                  <div className={configStyles.field}>
                    <label htmlFor="save-assignment" className={configStyles.label}>
                      Assignment
                    </label>
                    <SearchableSelect
                      id="save-assignment"
                      inputClassName={configStyles.input}
                      placeholder={
                        form.assignments === null
                          ? 'Loading assignments...'
                          : form.assignments.length === 0
                            ? 'No assignments in this course'
                            : 'Search assignments'
                      }
                      value={String(form.assignment?.id ?? '')}
                      options={(form.assignments ?? []).map((a) => ({ value: String(a.id), label: a.title }))}
                      emptyText="No assignments match"
                      disabled={!form.assignments?.length}
                      onChange={(id) => form.onAssignmentChange(Number(id))}
                    />
                  </div>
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
                      Added as a draft step worth {plural(form.labPoints, 'point')}.
                    </span>
                  </label>
                )}
              </fieldset>

              <fieldset className={`${configStyles.fieldset} ${styles.saveToStepSection}`}>
                <legend className={styles.saveToStepLegend}>2. Grader config</legend>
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

              <fieldset className={`${configStyles.fieldset} ${styles.saveToStepSection}`}>
                <legend className={styles.saveToStepLegend}>3. Student code</legend>
                <label className={configStyles.checkboxOption}>
                  <input
                    type="checkbox"
                    checked={form.singleContainer}
                    onChange={(e) => form.onSingleContainerChange(e.target.checked)}
                  />
                  Run student code in the grader&apos;s container
                </label>
              </fieldset>

              <CheckOutcome form={form} />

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

/** What saving means for how the step's submissions are graded. */
function CheckOutcome({ form }: { form: SaveToStepForm }) {
  if (form.targetMode === 'existing' && !form.step) return null;
  const keepsSettings = form.configMode === 'new' || form.updateConfig || form.config?.differences.length === 0;
  const isSingleContainer = form.singleContainer;
  if (!isSingleContainer && form.hasPassedCheck && keepsSettings) return null;
  return (
    <div
      className={`${configStyles.callout} ${configStyles.calloutWarning} ${styles.saveToStepCallout}`}
      role="note"
    >
      <span className={configStyles.calloutTitle}>
        {isSingleContainer ? 'Not tamper-resistant' : 'Submissions will be on hold'}
      </span>
      <span>
        {isSingleContainer
          ? "This step runs student code in the grader's container, where it can read tests or change its own score."
          : form.hasPassedCheck
            ? "The grader check passed with the lab's settings, not the selected config's."
            : 'This grader has not passed the grader check.'}
      </span>
    </div>
  );
}

/** Picking an existing step, and what saving will change on it. */
function ExistingStepFields({ form }: { form: SaveToStepForm }) {
  const step = form.step;
  return (
    <>
      <div className={configStyles.field}>
        <label htmlFor="save-step" className={configStyles.label}>
          Step
        </label>
        <SearchableSelect
          id="save-step"
          inputClassName={configStyles.input}
          placeholder={
            form.steps === null
              ? 'Loading steps...'
              : form.steps.length === 0
                ? 'No steps in this assignment'
                : 'Search steps'
          }
          value={String(step?.id ?? '')}
          options={(form.steps ?? []).map((s) => ({ value: String(s.id), label: stepLabel(s) }))}
          emptyText="No steps match"
          disabled={!form.steps?.length}
          onChange={(id) => form.onStepChange(Number(id))}
        />
      </div>
      {step && (
        <>
          <ul className={styles.saveToStepNotes}>
            {!step.autograded && <li>It becomes an autograded step.</li>}
            {step.hasGrader && <li>Its current grader zip is replaced.</li>}
            {step.submissionCount > 0 && (
              <li>
                {plural(step.submissionCount, 'student has', 'students have')} already submitted. Existing grades are
                unchanged; re-grade from Grading runs if needed.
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
  const savingToChecked = 
    savingToUser && (form.step?.graderState === 'READY' || form.step?.graderState === 'WAITING');
  const othersChecked = config ? Math.max(0, config.checkedStepCount - (savingToChecked ? 1 : 0)) : 0;
  return (
    <div className={configStyles.checkboxNested}>
      <div className={configStyles.field}>
        <label htmlFor="save-config" className={configStyles.label}>
          Config
        </label>
        <SearchableSelect
          id="save-config"
          inputClassName={configStyles.input}
          placeholder="Search configs"
          value={String(config?.id ?? '')}
          options={form.configs.map((c) => ({ value: String(c.id), label: configLabel(c) }))}
          emptyText="No configs match"
          onChange={(id) => form.onConfigChange(Number(id))}
        />
      </div>
      {config && config.differences.length > 0 && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning} ${styles.saveToStepCallout}`}>
          <span className={configStyles.calloutTitle}>Differs from lab settings</span>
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
              {othersChecked > 0 && (
                <span className={`${configStyles.hint} ${configStyles.checkboxHint}`}>
                  Updating puts new submissions on {plural(othersChecked, 'checked step')} on hold until{' '}
                  {othersChecked === 1 ? 'it passes' : 'each passes'} the grader check again.
                </span>
              )}
              {!form.updateConfig && (
                <span className={configStyles.hint}>
                  If not updated, the step will grade with {config.name}&apos;s existing settings.
                </span>
              )}
            </>
          ) : (
            <span className={configStyles.hint}>
              {config.isSystemDefault
                ? 'Only admins can edit the app default.'
                : 'This config is read-only.'}{' '}
              Create a new config to preserve your lab&apos;s settings.
            </span>
          )}
        </div>
      )}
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
        {saved.graderState !== 'READY' && (
          <p className={configStyles.hint}>
            {saved.graderState === 'SINGLE_CONTAINER'
              ? "Student code runs in the grader's container and can read tests or change its own score."
              : 'New submissions stay on hold until this grader passes the grader check.'}
          </p>
        )}
      </div>
      <div className={modalStyles.modalActions}>
        <button type="button" className={modalStyles.cancelButton} onClick={onClose}>
          Close
        </button>
        <AppLink href={assignmentHref(saved.courseId, saved.assignmentId)} className={modalStyles.publishButton}>
          Open the assignment
        </AppLink>
      </div>
    </>
  );
}
