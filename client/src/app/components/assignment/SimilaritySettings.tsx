'use client';

import {
  BOILERPLATE_RANGE,
  DEFAULT_BOILERPLATE_PERCENT,
  DEFAULT_THRESHOLD_PERCENT,
  THRESHOLD_RANGE,
} from '@/app/components/similarity/types';
import type { StepEditorFormState } from './types';
import styles from './StepEditorModal.module.css';

type SimilarityFields = Pick<
  StepEditorFormState,
  | 'checkSimilarity'
  | 'setCheckSimilarity'
  | 'boilerplatePercent'
  | 'setBoilerplatePercent'
  | 'thresholdPercent'
  | 'setThresholdPercent'
>;

/** Whether the step's submissions are compared with each other, and how strictly. */
export function SimilaritySettings({ form }: { form: SimilarityFields }) {
  return (
    <section className={styles.section} aria-labelledby="section-similarity">
      <h3 id="section-similarity" className={styles.sectionTitle}>
        Similarity
      </h3>
      {/* COPY-AUDIT: claude-opus */}
      <div className={styles.fieldGroup}>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            className={styles.checkbox}
            checked={form.checkSimilarity}
            onChange={(e) => form.setCheckSimilarity(e.target.checked)}
          />
          <span>Check for similar submissions</span>
        </label>
        <span className={styles.hint}>Results are visible to instructors and TAs only.</span>
      </div>
      {form.checkSimilarity && (
        <div className={styles.formRowTwoCol}>
          <PercentOverride
            id="step-similarity-threshold"
            label="Custom match threshold"
            unit="% match"
            hint={`Flags submissions at or above this match. Default ${DEFAULT_THRESHOLD_PERCENT}%.`}
            range={THRESHOLD_RANGE}
            defaultValue={DEFAULT_THRESHOLD_PERCENT}
            value={form.thresholdPercent}
            onChange={form.setThresholdPercent}
          />
          <PercentOverride
            id="step-similarity-boilerplate"
            label="Custom starter code cutoff"
            unit="% of the class"
            hint={`Ignores code shared by more students than this. Default ${DEFAULT_BOILERPLATE_PERCENT}%.`}
            range={BOILERPLATE_RANGE}
            defaultValue={DEFAULT_BOILERPLATE_PERCENT}
            value={form.boilerplatePercent}
            onChange={form.setBoilerplatePercent}
          />
        </div>
      )}
    </section>
  );
}

interface PercentOverrideProps {
  id: string;
  label: string;
  unit: string;
  hint: string;
  range: { min: number; max: number };
  defaultValue: number;
  /** Null for the default */
  value: number | null;
  onChange: (value: number | null) => void;
}

function PercentOverride({ id, label, unit, hint, range, defaultValue, value, onChange }: PercentOverrideProps) {
  return (
    <div className={styles.fieldGroup}>
      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={value !== null}
          onChange={(e) => onChange(e.target.checked ? defaultValue : null)}
        />
        <span>{label}</span>
      </label>
      {value !== null && (
        <div className={styles.inlineField}>
          <input
            id={id}
            className={`${styles.input} ${styles.inputShort}`}
            type="number"
            min={range.min}
            max={range.max}
            required
            aria-label={label}
            value={value === 0 ? '' : value}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <span className={styles.unit}>{unit}</span>
        </div>
      )}
      <span className={styles.hint}>{hint}</span>
    </div>
  );
}
