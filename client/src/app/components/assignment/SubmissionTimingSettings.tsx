'use client';

import { NumberSpinner } from '@/app/components/number-spinner';
import { formatMinutes, MAX_STEP_WAIT_MINUTES } from './stepTiming';
import type { StepEditorFormState } from './types';
import styles from './StepEditorModal.module.css';

type TimingFields = Pick<
  StepEditorFormState,
  | 'isAutograde'
  | 'resubmitCooldownMinutes'
  | 'setResubmitCooldownMinutes'
  | 'gradingDelayMinutes'
  | 'setGradingDelayMinutes'
>;

const DEFAULT_COOLDOWN_MINUTES = 30;
const DEFAULT_GRADING_DELAY_MINUTES = 10;

/** How long students wait between submissions, and before an autograded one is graded. */
export function SubmissionTimingSettings({ form }: { form: TimingFields }) {
  return (
    <section className={styles.section} aria-labelledby="section-timing">
      <h3 id="section-timing" className={styles.sectionTitle}>
        Submission timing
      </h3>
      <div className={styles.formRowTwoCol}>
        <MinutesSetting
          id="step-resubmit-cooldown"
          label="Resubmission cooldown"
          hint="Time students wait after submitting before their next attempt."
          defaultMinutes={DEFAULT_COOLDOWN_MINUTES}
          value={form.resubmitCooldownMinutes}
          onChange={form.setResubmitCooldownMinutes}
        />
        {form.isAutograde && (
          <MinutesSetting
            id="step-grading-delay"
            label="Grading delay"
            hint="Holds each submission before it enters the grading queue."
            defaultMinutes={DEFAULT_GRADING_DELAY_MINUTES}
            value={form.gradingDelayMinutes}
            onChange={form.setGradingDelayMinutes}
          />
        )}
      </div>
    </section>
  );
}

interface MinutesSettingProps {
  id: string;
  label: string;
  hint: string;
  defaultMinutes: number;
  /** Null when the setting is off */
  value: number | null;
  onChange: (value: number | null) => void;
}

function MinutesSetting({ id, label, hint, defaultMinutes, value, onChange }: MinutesSettingProps) {
  return (
    <div className={styles.fieldGroup}>
      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={value !== null}
          onChange={(e) => onChange(e.target.checked ? defaultMinutes : null)}
        />
        <span>{label}</span>
      </label>
      {value !== null && (
        <div className={styles.inlineField}>
          <NumberSpinner
            id={id}
            min={1}
            max={MAX_STEP_WAIT_MINUTES}
            value={value}
            onChange={(minutes) => onChange(minutes ?? 1)}
            aria-label={`${label} in minutes`}
          />
          <span className={styles.unit}>
            {value === 1 ? 'minute' : 'minutes'}
            {/* 1440 is hard to read as a day */}
            {value >= 60 && ` (${formatMinutes(value)})`}
          </span>
        </div>
      )}
      <span className={styles.hint}>{hint}</span>
    </div>
  );
}
