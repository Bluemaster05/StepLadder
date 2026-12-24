'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  summarizeConfig,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
  type PlatformLimitsDraft,
} from './types';
import { Pager, usePagedList } from '@/app/components/pager';
import styles from './grader-configs.module.css';

const CONFIGS_PAGE_SIZE = 20;
/** Fewer than this are quicker to read than to search */
const SEARCH_FROM = 5;

export interface GraderConfigsListViewProps {
  configs: GraderConfigResponseDto[];
  loading: boolean;
  error: string | null;
  newHref: string;
  configHref: (id: number) => string;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
  /** Create a config from an exported JSON file. */
  onImport: (file: File) => void;
  importing: boolean;
  importErrors: string[];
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
  onImport,
  importing,
  importErrors,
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
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matching = configs.filter(
    (config) =>
      !query ||
      config.name.toLowerCase().includes(query) ||
      config.image.toLowerCase().includes(query) ||
      config.description?.toLowerCase().includes(query)
  );
  const { pageItems, pager, listRef } = usePagedList(matching, { pageSize: CONFIGS_PAGE_SIZE, resetKey: query });

  return (
    <div className={styles.container}>
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Grader configs</h1>
          <div className={styles.titleLine} aria-hidden="true" />
          <label className={`${styles.button} ${importing ? styles.buttonDisabled : ''}`}>
            {importing ? 'Importing...' : 'Import JSON'}
            <input
              type="file"
              accept="application/json,.json"
              className={styles.visuallyHidden}
              disabled={importing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Cleared so picking the same file again still triggers an import
                e.target.value = '';
                if (file) onImport(file);
              }}
            />
          </label>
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
      {importErrors.length > 0 && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          <span className={styles.calloutTitle}>That file couldn&apos;t be imported.</span>
          <ul className={styles.errorList}>
            {importErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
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
            <>
              {configs.length > SEARCH_FROM && (
                <input
                  type="search"
                  className={`${styles.input} ${styles.listSearch}`}
                  placeholder="Search configs by name or image"
                  aria-label="Search grader configs"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              {matching.length === 0 && <div className={styles.emptyState}>No configs match your search.</div>}
              <div className={styles.configList} ref={listRef}>
                {pageItems.map((config) => {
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
                          View
                        </Link>
                        {config.canEdit && (
                          <Link href={`${configHref(config.id)}/edit`} className={styles.button}>
                            Edit
                          </Link>
                        )}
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
              <Pager {...pager} label="Config pages" />
            </>
          )}
        </div>

        {isAdmin && limits && (
          <section className={`${styles.section} ${styles.panel} ${styles.limitsSection}`} aria-labelledby="limits-title">
            <h2 id="limits-title" className={styles.sectionTitle}>
              Platform limits (platform admins)
            </h2>
            <p className={styles.panelIntro}>
              No grader config can ask for more than this, and no step can accept bigger uploads.
              Lowering a limit also holds existing configs and steps to it. The build limits apply
              when a config&apos;s setup or build command is built into an image. Playground shells
              are live terminals teachers open in a grading container; each one holds a container
              for up to an hour.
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
              <label className={styles.field}>
                <span className={styles.label}>Longest image build (seconds)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={30}
                  max={86400}
                  value={limitsDraft.maxBuildSeconds}
                  onChange={(e) => onLimitsDraftChange({ maxBuildSeconds: e.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Image build memory (MB)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={256}
                  max={65536}
                  value={limitsDraft.maxBuildMemoryMb}
                  onChange={(e) => onLimitsDraftChange({ maxBuildMemoryMb: e.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Largest built image (MB)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={256}
                  max={262144}
                  value={limitsDraft.maxImageMb}
                  onChange={(e) => onLimitsDraftChange({ maxImageMb: e.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Playground shells open at once</span>
                <input
                  className={styles.input}
                  type="number"
                  min={0}
                  max={100}
                  value={limitsDraft.maxSandboxSessions}
                  onChange={(e) => onLimitsDraftChange({ maxSandboxSessions: e.target.value })}
                />
              </label>
              <label className={styles.checkboxOption}>
                <input
                  type="checkbox"
                  checked={limitsDraft.sandboxShellEnabled}
                  onChange={(e) => onLimitsDraftChange({ sandboxShellEnabled: e.target.checked })}
                />
                Teachers can open playground shells
              </label>
              <label className={styles.checkboxOption}>
                <input
                  type="checkbox"
                  checked={limitsDraft.agentAccessEnabled}
                  onChange={(e) => onLimitsDraftChange({ agentAccessEnabled: e.target.checked })}
                />
                Teachers&apos; coding agents can use the playground (access tokens)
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
