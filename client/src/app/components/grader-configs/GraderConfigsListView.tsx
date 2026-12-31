'use client';

import { ConfigCardSkeletons, FieldPanelSkeleton } from './ConfigSkeletons';
import { useRevealClass } from '@/app/components/skeleton';
import { useState, type ReactNode } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import {
  summarizeConfig,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
  type PlatformLimitsDraft,
} from './types';
import { Pager, usePagedList } from '@/app/components/pager';
import { PlatformLimitsFacts } from './PlatformLimitsFacts';
import { CapacityCalculatorModal } from './CapacityCalculatorModal';
import { formatGb } from './capacity';
import styles from './grader-configs.module.css';

const CONFIGS_PAGE_SIZE = 20;
/** Fewer than this are quicker to read than to search */
const SEARCH_FROM = 5;

export interface GraderConfigsListViewProps {
  configs: GraderConfigResponseDto[];
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  newHref: string;
  configHref: (id: number) => string;
  onDuplicate: (id: number) => void;
  onDelete: (id: number) => void;
  /** Create a config from an exported JSON file. */
  onImport: (file: File) => void;
  importing: boolean;
  busyConfigId: number | null;
  /** Whether the user can have configs of their own: a student who is a platform viewer can't */
  canCreate: boolean;
  /** Platform admins and viewers: usage covers every course, and the platform limits show */
  isPlatformWide: boolean;
  /** Platform admins only; viewers see the limits as text */
  canEditLimits: boolean;
  limits: GraderLimitsDto | null;
  limitsDraft: PlatformLimitsDraft;
  onLimitsDraftChange: (patch: Partial<PlatformLimitsDraft>) => void;
  onSaveLimits: () => void;
  savingLimits: boolean;
  /** Confirmed grader checks (CheckConfirmationsPanel), for platform admins and viewers. */
  confirmations?: ReactNode;
}

export function GraderConfigsListView({
  configs,
  loading,
  error,
  onRetry,
  newHref,
  configHref,
  onDuplicate,
  onDelete,
  onImport,
  importing,
  busyConfigId,
  canCreate,
  isPlatformWide,
  canEditLimits,
  limits,
  limitsDraft,
  onLimitsDraftChange,
  onSaveLimits,
  savingLimits,
  confirmations,
}: GraderConfigsListViewProps) {
  const reveal = useRevealClass(loading && configs.length === 0);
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
  const [calculatorOpen, setCalculatorOpen] = useState(false);

  return (
    <div className={styles.container}>
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Grader configs</h1>
          <div className={styles.titleLine} aria-hidden="true" />
          {canCreate && (
            <>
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
              <AppLink href={newHref} className={`${styles.button} ${styles.buttonPrimary}`}>
                New config
              </AppLink>
            </>
          )}
        </div>
        <p className={styles.subtitle}>
          Container environments, commands, and resource limits for autograded steps.
        </p>
      </div>

      <div className={isPlatformWide ? styles.formLayout : undefined}>
        <div>
          {loading && configs.length === 0 ? (
            <ConfigCardSkeletons
              label="Loading grader configs..."
              count={4}
              metaLines={2}
              buttons={canCreate ? ['58px', '52px', '92px'] : ['58px']}
            />
          ) : error ? (
            <LoadError message={error} onRetry={onRetry} />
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
              <div className={`${styles.configList} ${reveal}`} ref={listRef}>
                {pageItems.map((config) => {
                  const busy = busyConfigId === config.id;
                  const canDelete = config.canEdit && !config.isSystemDefault;
                  return (
                    <div key={config.id} className={styles.configCard}>
                      <div className={styles.configText}>
                        <span>
                          <AppLink href={configHref(config.id)} className={styles.configName}>
                            {config.name}
                          </AppLink>
                          {config.isSystemDefault && <span className={styles.tag}>App default</span>}
                          {config.networkAccess === 'FULL' && (
                            <span className={`${styles.tag} ${styles.tagWarning}`}>Internet access</span>
                          )}
                          {config.recordActivity && <span className={styles.tag}>Activity log</span>}
                        </span>
                        <span className={styles.configMeta}>{summarizeConfig(config)}</span>
                        <span className={styles.configMeta}>
                          Used by {config.usageCount} {isPlatformWide ? '' : 'of your '}autograded step
                          {config.usageCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className={styles.configActions}>
                        <AppLink href={configHref(config.id)} className={styles.button}>
                          View
                        </AppLink>
                        {config.canEdit && (
                          <AppLink href={`${configHref(config.id)}/edit`} className={styles.button}>
                            Edit
                          </AppLink>
                        )}
                        {canCreate && (
                          <button
                            type="button"
                            className={styles.button}
                            onClick={() => onDuplicate(config.id)}
                            disabled={busy}
                          >
                            Duplicate
                          </button>
                        )}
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
          {isPlatformWide && confirmations}
        </div>

        {isPlatformWide && !limits && loading && <FieldPanelSkeleton fields={8} columns={1} />}
        {isPlatformWide && limits && (
          <section className={`${styles.section} ${styles.panel} ${styles.limitsSection}`} aria-labelledby="limits-title">
            <h2 id="limits-title" className={styles.sectionTitle}>
              {canEditLimits ? 'Platform limits (platform admins)' : 'Platform limits'}
            </h2>
            {canEditLimits && (
              <p className={styles.panelIntro}>
                Runner concurrency, CPU caps, and upper bounds for configs, uploads, image builds, and
                playground shells. Concurrency changes apply live without restarting.
              </p>
            )}

            {limits.hostResources && limits.recommendedCapacity && (
              <div className={styles.recommendationBox}>
                <div className={styles.recommendationHead}>
                  <span className={styles.recommendationTitle}>Detected server</span>
                  <span className={styles.recommendationSource}>
                    {limits.hostResources.source === 'docker' ? 'Docker host' : 'API host'}
                  </span>
                </div>
                <div className={styles.specLine}>
                  <strong>{limits.hostResources.cpuCores}</strong> vCPU
                  {limits.hostResources.cpuCores === 1 ? '' : 's'} ·{' '}
                  <strong>{formatGb(limits.hostResources.memoryMb)}</strong> RAM
                  {limits.hostResources.freeDiskMb !== null &&
                    limits.hostResources.freeDiskMb !== undefined && (
                      <>
                        {' '}
                        · <strong>{formatGb(limits.hostResources.freeDiskMb)}</strong> free disk
                      </>
                    )}
                </div>
                <p className={styles.recommendationSummary}>
                  Recommended: <strong>{limits.recommendedCapacity.gradingConcurrency}</strong>{' '}
                  student · <strong>{limits.recommendedCapacity.sandboxConcurrency}</strong>{' '}
                  playground · <strong>{limits.recommendedCapacity.graderCpuLimit}</strong> vCPU cap
                  · <strong>{limits.recommendedCapacity.maxSandboxSessions}</strong> shells
                </p>
                <p className={styles.hint}>{limits.recommendedCapacity.summary}</p>
                {canEditLimits && (
                  <div className={styles.recommendationActions}>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => {
                        const rec = limits.recommendedCapacity;
                        if (!rec) return;
                        onLimitsDraftChange({
                          gradingConcurrency: String(rec.gradingConcurrency),
                          sandboxConcurrency: String(rec.sandboxConcurrency),
                          graderCpuLimit: String(rec.graderCpuLimit),
                          maxSandboxSessions: String(rec.maxSandboxSessions),
                          maxGraderMemoryMb: String(rec.maxGraderMemoryMb),
                          maxBuildMemoryMb: String(rec.maxBuildMemoryMb),
                        });
                      }}
                    >
                      Apply recommended
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => setCalculatorOpen(true)}
                    >
                      Capacity calculator
                    </button>
                  </div>
                )}
              </div>
            )}

            {canEditLimits && !limits.hostResources && (
              <div className={styles.recommendationActions}>
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => setCalculatorOpen(true)}
                >
                  Open capacity calculator
                </button>
              </div>
            )}

            {canEditLimits ? (
              <div className={styles.limitsForm}>
                <h3 className={styles.limitsGroupTitle}>Runner capacity &amp; CPU</h3>
                <label className={styles.field}>
                  <span className={styles.label}>Student grading concurrency</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={64}
                    value={limitsDraft.gradingConcurrency}
                    onChange={(e) => onLimitsDraftChange({ gradingConcurrency: e.target.value })}
                  />
                  <span className={styles.hint}>Student submissions graded at once (applies live).</span>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Playground run concurrency</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={32}
                    value={limitsDraft.sandboxConcurrency}
                    onChange={(e) => onLimitsDraftChange({ sandboxConcurrency: e.target.value })}
                  />
                  <span className={styles.hint}>Lab test runs graded at once (applies live).</span>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>CPU limit per container (vCPUs)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={0.25}
                    max={64}
                    step={0.25}
                    value={limitsDraft.graderCpuLimit}
                    onChange={(e) => onLimitsDraftChange({ graderCpuLimit: e.target.value })}
                  />
                  <span className={styles.hint}>
                    Hard CPU cap per grading or playground container (e.g. 1 or 1.5). Stops runaway
                    runs from starving other jobs.
                  </span>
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
                  <span className={styles.hint}>
                    Live teacher terminals across the site (each holds a container up to an hour).
                  </span>
                </label>

                <h3 className={styles.limitsGroupTitle}>Grader &amp; upload caps</h3>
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

                <h3 className={styles.limitsGroupTitle}>Image build caps</h3>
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

                <h3 className={styles.limitsGroupTitle}>Playground access</h3>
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
            ) : (
              <PlatformLimitsFacts limits={limits} />
            )}
          </section>
        )}
      </div>

      {canEditLimits && limits && calculatorOpen && (
        <CapacityCalculatorModal
          hostResources={limits.hostResources}
          limits={limits}
          initialDials={{
            gradingConcurrency: Number(limitsDraft.gradingConcurrency) || limits.gradingConcurrency,
            sandboxConcurrency: Number(limitsDraft.sandboxConcurrency) || limits.sandboxConcurrency,
            graderCpuLimit: Number(limitsDraft.graderCpuLimit) || limits.graderCpuLimit,
            maxSandboxSessions:
              limitsDraft.maxSandboxSessions === ''
                ? limits.maxSandboxSessions
                : Number(limitsDraft.maxSandboxSessions),
          }}
          onApply={(dials) => {
            onLimitsDraftChange({
              gradingConcurrency: String(dials.gradingConcurrency),
              sandboxConcurrency: String(dials.sandboxConcurrency),
              graderCpuLimit: String(dials.graderCpuLimit),
              maxSandboxSessions: String(dials.maxSandboxSessions),
            });
          }}
          onClose={() => setCalculatorOpen(false)}
        />
      )}
    </div>
  );
}
