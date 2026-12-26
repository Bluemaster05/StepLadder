'use client';

import { ConfigCardSkeletons } from '@/app/components/grader-configs/ConfigSkeletons';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { GraderConfigFacts } from '@/app/components/grader-configs/GraderConfigFacts';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import { SearchableSelect } from '@/app/components/searchable-select';
import { InfoTip } from '@/app/components/tooltip';
import type { LabSummaryDto } from './types';
import styles from './playground.module.css';
import { LoadError } from '@/app/components/load-error';

const LABS_PAGE_SIZE = 20;
/** Fewer than this are quicker to read than to search */
const SEARCH_FROM = 5;

export interface PlaygroundListViewProps {
  labs: LabSummaryDto[];
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  labHref: (id: number) => string;
  /** The Coding agents page. */
  agentsHref: string;
  /** Saved configs a new lab can start from. */
  configOptions: GraderConfigOption[];
  newName: string;
  onNewNameChange: (name: string) => void;
  /** null: start from the app default. */
  newFromConfigId: number | null;
  onNewFromConfigChange: (id: number | null) => void;
  onCreate: () => void;
  creating: boolean;
  createError: string | null;
  onDelete: (id: number) => void;
  busyLabId: number | null;
}

/** The teacher's labs, and a form to start a new one. */
export function PlaygroundListView({
  labs,
  loading,
  error,
  onRetry,
  labHref,
  agentsHref,
  configOptions,
  newName,
  onNewNameChange,
  newFromConfigId,
  onNewFromConfigChange,
  onCreate,
  creating,
  createError,
  onDelete,
  busyLabId,
}: PlaygroundListViewProps) {
  // UI-only: which lab is waiting for delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const startingConfig = configOptions.find((option) =>
    newFromConfigId === null ? option.isSystemDefault : option.id === newFromConfigId
  );
  const query = search.trim().toLowerCase();
  const matching = labs.filter(
    (lab) => !query || lab.name.toLowerCase().includes(query) || lab.image.toLowerCase().includes(query)
  );
  const { pageItems, pager, listRef } = usePagedList<LabSummaryDto, HTMLUListElement>(matching, {
    pageSize: LABS_PAGE_SIZE,
    resetKey: query,
  });

  return (
    <div className={configStyles.container}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Grading playground</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Isolated sandbox for testing graders against sample submissions.
        </p>
        <div className={configStyles.titleActions}>
          <AppLink href={agentsHref} className={configStyles.button}>
            Connect a coding agent
          </AppLink>
        </div>
      </div>

      <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="new-lab-title">
        <h2 id="new-lab-title" className={configStyles.sectionTitle}>
          New lab
        </h2>
        <form
          className={styles.newLabForm}
          onSubmit={(e) => {
            e.preventDefault();
            onCreate();
          }}
        >
          <label className={configStyles.field}>
            <span className={configStyles.label}>Name</span>
            <input
              className={configStyles.input}
              value={newName}
              onChange={(e) => onNewNameChange(e.target.value)}
              placeholder="e.g. Python unit tests"
              maxLength={80}
            />
          </label>
          <div className={configStyles.field}>
            <span className={configStyles.labelRow}>
              <label htmlFor="new-lab-config" className={configStyles.label}>
                Start from
              </label>
              {startingConfig && (
                <InfoTip label={startingConfig.label}>
                  <GraderConfigFacts config={startingConfig} />
                </InfoTip>
              )}
            </span>
            <SearchableSelect
              id="new-lab-config"
              inputClassName={configStyles.input}
              placeholder="Search configs"
              value={String(newFromConfigId ?? '')}
              allOption={{ value: '', label: 'App default config' }}
              options={configOptions
                .filter((option) => !option.isSystemDefault)
                .map((option) => ({ value: String(option.id), label: option.label }))}
              emptyText="No configs match"
              onChange={(value) => onNewFromConfigChange(value ? Number(value) : null)}
            />
          </div>
          <button
            type="submit"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            disabled={creating || !newName.trim()}
          >
            {creating ? 'Creating...' : 'Create lab'}
          </button>
        </form>
        {createError && (
          <p className={`${configStyles.hint} ${styles.resultError}`} role="alert">
            {createError}
          </p>
        )}
      </section>

      <section aria-labelledby="labs-title">
        <h2 id="labs-title" className={configStyles.sectionTitle}>
          Your labs
        </h2>
        {loading ? (
          <ConfigCardSkeletons label="Loading labs..." />
        ) : error ? (
          <LoadError message={error} onRetry={onRetry} />
        ) : labs.length === 0 ? (
          <div className={configStyles.emptyState}>No labs yet.</div>
        ) : (
          <>
            {labs.length > SEARCH_FROM && (
              <input
                type="search"
                className={`${configStyles.input} ${configStyles.listSearch}`}
                placeholder="Search labs by name or image"
                aria-label="Search labs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            {matching.length === 0 && <div className={configStyles.emptyState}>No labs match your search.</div>}
            <ul className={styles.labList} ref={listRef}>
              {pageItems.map((lab) => (
                <li key={lab.id} className={configStyles.configCard}>
                  <div className={configStyles.configText}>
                    <AppLink href={labHref(lab.id)} className={configStyles.configName}>
                      {lab.name}
                    </AppLink>
                    <span className={configStyles.configMeta}>
                      {lab.image} · {lab.sampleCount} {lab.sampleCount === 1 ? 'sample' : 'samples'}
                      {!lab.hasGrader && ' · no grader yet'}
                    </span>
                  </div>
                  <div className={configStyles.configActions}>
                    {confirmDeleteId === lab.id ? (
                      <>
                        <button
                          type="button"
                          className={`${configStyles.button} ${configStyles.buttonDanger}`}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDelete(lab.id);
                          }}
                          disabled={busyLabId === lab.id}
                        >
                          Delete lab
                        </button>
                        <button type="button" className={configStyles.button} onClick={() => setConfirmDeleteId(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={configStyles.button}
                        onClick={() => setConfirmDeleteId(lab.id)}
                        disabled={busyLabId === lab.id}
                      >
                        {busyLabId === lab.id ? 'Deleting...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pager {...pager} label="Lab pages" />
          </>
        )}
      </section>
    </div>
  );
}
