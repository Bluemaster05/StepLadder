'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  summarizeConfig,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
  type PlatformLimitsDraft,
} from './types';
import styles from './grader-configs.module.css';

export interface GraderConfigsListViewProps {
  configs: GraderConfigResponseDto[];
  loading: boolean;
  error: string | null;
  newHref: string;
  configHref: (id: number) => string;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
  busyConfigId: number | null;
  actionMessage: string | null;
  // Platform admins only
  isAdmin: boolean;
  limits: GraderLimitsDto | null;
  limitsDraft: PlatformLimitsDraft;
  onLimitsDraftChange: (patch: Partial<PlatformLimitsDraft>) => void;
  onSaveLimits: () => void;
  savingLimits: boolean;
  limitsMessage: string | null;
}

export function GraderConfigsListView({
  configs,
  loading,
  error,
  newHref,
  configHref,
  onDuplicate,
  onDelete,
  busyConfigId,
  actionMessage,
  isAdmin,
  limits,
  limitsDraft,
  onLimitsDraftChange,
  onSaveLimits,
  savingLimits,
  limitsMessage,
}: GraderConfigsListViewProps) {
  // UI-only: which config is waiting for delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  return (
    <div className={styles.container}>
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Grader configs</h1>
          <div className={styles.titleLine} aria-hidden="true" />
          <Link href={newHref} className={`${styles.button} ${styles.buttonPrimary}`}>
            New config
          </Link>
        </div>
        <p className={styles.subtitle}>
          A grader config is the environment your autograder runs in: where its files go, the
          command that starts it, its time and memory limits, and whether it can reach the
          internet. Steps without their own config use the app default.
        </p>
      </div>

      {error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {error}
        </div>
      )}
      {actionMessage && (
        <div className={styles.callout} role="status">
          {actionMessage}
        </div>
      )}

      <div className={isAdmin ? styles.formLayout : undefined}>
        <div>
          {loading && configs.length === 0 ? (
            <div className={styles.emptyState}>Loading grader configs...</div>
          ) : (
            <div className={styles.configList}>
              {configs.map((config) => {
                const busy = busyConfigId === config.id;
                const canDelete = config.canEdit && !config.isSystemDefault;
                return (
                  <div key={config.id} className={styles.configCard}>
                    <div className={styles.configText}>
                      <span>
                        <Link href={configHref(config.id)} className={styles.configName}>
                          {config.name}
                        </Link>
                        {config.isSystemDefault && <span className={styles.tag}>App default</span>}
                        {config.networkAccess === 'FULL' && (
                          <span className={`${styles.tag} ${styles.tagWarning}`}>Internet access</span>
                        )}
                        {config.recordActivity && <span className={styles.tag}>Activity log</span>}
                      </span>
                      <span className={styles.configMeta}>{summarizeConfig(config)}</span>
                      <span className={styles.configMeta}>
                        Used by {config.usageCount} {isAdmin ? '' : 'of your '}autograded step
                        {config.usageCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className={styles.configActions}>
                      <Link href={configHref(config.id)} className={styles.button}>
                        {config.canEdit ? 'Edit' : 'View'}
                      </Link>
                      <button
                        type="button"
                        className={styles.button}
                        onClick={() => onDuplicate(config.id)}
                        disabled={busy}
                      >
                        Duplicate
                      </button>
                      {canDelete &&
                        (confirmDeleteId === config.id ? (
                          <>
                            <button
                              type="button"
                              className={`${styles.button} ${styles.buttonDanger}`}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDelete(config.id);
                              }}
                              disabled={busy}
                            >
                              Delete for good
                            </button>
                            <button type="button" className={styles.button} onClick={() => setConfirmDeleteId(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={styles.button}
                            onClick={() => setConfirmDeleteId(config.id)}
                            disabled={busy || config.usageCount > 0}
                            title={
                              config.usageCount > 0
                                ? 'Switch the steps using this config to another one first'
                                : undefined
                            }
                          >
                            Delete
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {isAdmin && limits && (
          <section className={`${styles.section} ${styles.panel} ${styles.limitsSection}`} aria-labelledby="limits-title">
            <h2 id="limits-title" className={styles.sectionTitle}>
              Platform limits (platform admins)
            </h2>
            <p className={styles.panelIntro}>
              No grader config can ask for more than this, and no step can accept bigger uploads.
              Lowering a limit also holds existing configs and steps to it.
            </p>
            <div className={styles.limitsForm}>
              <label className={styles.field}>
                <span className={styles.label}>Longest time limit (seconds)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={1}
                  value={limitsDraft.maxGraderTimeoutSeconds}
                  onChange={(e) => onLimitsDraftChange({ maxGraderTimeoutSeconds: e.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Most memory (MB)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={64}
                  value={limitsDraft.maxGraderMemoryMb}
                  onChange={(e) => onLimitsDraftChange({ maxGraderMemoryMb: e.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Max upload size (MB)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={1}
                  value={limitsDraft.maxUploadMb}
                  onChange={(e) => onLimitsDraftChange({ maxUploadMb: e.target.value })}
                />
              </label>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={onSaveLimits}
                disabled={savingLimits}
              >
                {savingLimits ? 'Saving...' : 'Save limits'}
              </button>
            </div>
            {limitsMessage && (
              <p className={styles.notice} role="status">
                {limitsMessage}
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
