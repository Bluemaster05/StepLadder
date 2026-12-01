'use client';

import Link from 'next/link';
import {
  draftProblems,
  type GraderConfigDraft,
  type GraderConfigResponseDto,
  type GraderConfigTab,
  type GraderLimitsDto,
} from './types';
import { ContractPreview } from './GraderConfigParts';
import { GraderConfigFields } from './GraderConfigFields';
import styles from './grader-configs.module.css';

export interface GraderConfigFormViewProps {
  mode: 'create' | 'edit';
  /** Where Cancel and the back link go: the config's page, or the list for a new one. */
  backHref: string;
  backLabel: string;
  loading: boolean;
  loadError: string | null;
  /** The saved config, when editing. */
  config: GraderConfigResponseDto | null;
  draft: GraderConfigDraft | null;
  onChange: (patch: Partial<GraderConfigDraft>) => void;
  activeTab: GraderConfigTab;
  onTabChange: (tab: GraderConfigTab) => void;
  onSave: () => void;
  /** Leaves the form (asks first when there are unsaved changes). */
  onCancel: () => void;
  saving: boolean;
  saveErrors: string[];
  isDirty: boolean;
  limits: GraderLimitsDto | null;
  /** Steps using this config, when editing. */
  usageCount: number;
}

/**
 * Creating or editing a grader config, split into tabs that can be visited in any order. The
 * save button works from any tab once nothing is missing.
 */
export function GraderConfigFormView({
  mode,
  backHref,
  backLabel,
  loading,
  loadError,
  config,
  draft,
  onChange,
  activeTab,
  onTabChange,
  onSave,
  onCancel,
  saving,
  saveErrors,
  isDirty,
  limits,
  usageCount,
}: GraderConfigFormViewProps) {
  const back = (
    <Link
      href={backHref}
      className={styles.backLink}
      onClick={(e) => {
        // Goes through Cancel so unsaved changes are asked about first
        if (draft) {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <span aria-hidden="true">←</span> {backLabel}
    </Link>
  );

  if (!draft) {
    return (
      <div className={styles.container}>
        {back}
        {loading ? (
          <div className={styles.emptyState}>Loading grader config...</div>
        ) : (
          <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
            {loadError ?? 'This grader config could not be found.'}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'edit' && config && !config.canEdit) {
    return (
      <div className={styles.container}>
        {back}
        <div className={styles.callout} role="alert">
          <span className={styles.calloutTitle}>Only platform admins can change the app default.</span>
          Go back to the config to duplicate it and make your own version.
        </div>
      </div>
    );
  }

  const isDefault = config?.isSystemDefault ?? false;
  const problems = draftProblems(draft, limits);
  return (
    <div className={styles.container}>
      {back}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            {mode === 'create' ? 'New grader config' : `Edit ${config?.name || 'grader config'}`}
          </h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        {mode === 'create' && (
          <p className={styles.subtitle}>Starts from the app default. Change only what your grader needs.</p>
        )}
      </div>

      {isDefault && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="note">
          <span className={styles.calloutTitle}>You are editing the app default.</span>
          Every autograded step that doesn&apos;t choose its own config uses it, across all courses.
          Changing its paths, command or limits can break professors&apos; graders the next time a
          submission is graded. Prefer making a new config for new needs.
        </div>
      )}

      {!isDefault && mode === 'edit' && usageCount > 1 && (
        <div className={styles.callout} role="note">
          Used by {usageCount} steps. Changes apply to all of them the next time they are graded.
        </div>
      )}

      {saveErrors.length > 0 && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          <span className={styles.calloutTitle}>The config wasn&apos;t saved:</span>
          <ul className={styles.errorList}>
            {saveErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.formLayout}>
        <div className={`${styles.panel} ${styles.formPanel}`}>
          <GraderConfigFields
            draft={draft}
            onChange={onChange}
            activeTab={activeTab}
            onTabChange={onTabChange}
            limits={limits}
            problems={problems}
          />
        </div>

        <aside className={styles.contract} aria-labelledby="contract-title">
          <section className={styles.panel} aria-label="Save">
            {problems.length > 0 ? (
              <ul className={styles.problemList}>
                {problems.map((p) => (
                  <li key={p.message}>
                    <button type="button" className={styles.problemLink} onClick={() => onTabChange(p.tab)}>
                      {p.message}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.readyNote}>{isDirty || mode === 'create' ? 'Ready to save' : 'No changes'}</p>
            )}
            <div className={styles.formActions}>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={onSave}
                disabled={saving || problems.length > 0 || (mode === 'edit' && !isDirty)}
              >
                {saving ? 'Saving...' : mode === 'create' ? 'Create config' : 'Save changes'}
              </button>
              <button type="button" className={styles.button} onClick={onCancel} disabled={saving}>
                Cancel
              </button>
            </div>
          </section>

          <section className={styles.panel}>
            <h2 id="contract-title" className={styles.sectionTitle}>
              What your grader receives
            </h2>
            <ContractPreview draft={draft} />
          </section>
        </aside>
      </div>
    </div>
  );
}
