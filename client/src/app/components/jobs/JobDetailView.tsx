'use client';

import { DetailPageSkeleton } from '@/app/components/grading-runs/DetailSkeletons';
import { SkeletonTableRows, type SkeletonCell } from '@/app/components/skeleton';
import { Fragment, useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import { JobStatusPill } from './JobStatusPill';
import {
  CRON_PRESETS,
  SCHEDULE_PRESETS,
  describeCron,
  errorSummary,
  formatJobResult,
  formatUntil,
  jobScheduleLabel,
  runTriggerLabel,
  scheduleLabel,
  timezoneOptions,
  type CronDraft,
  type JobRelatedLink,
  type JobRunDto,
  type PlatformJobDto,
} from './types';
import { SearchableSelect } from '@/app/components/searchable-select';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import userStyles from '@/app/components/users/users.module.css';
import jobStyles from './jobs.module.css';

export interface JobDetailViewProps {
  job: PlatformJobDto | null;
  loading: boolean;
  /** Why loading the job, or the last refresh of it, failed */
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  /** The current page of runs, newest first */
  runs: JobRunDto[];
  runsLoading: boolean;
  /** 1-based */
  page: number;
  totalPages: number;
  onPreviousPage: () => void;
  onNextPage: () => void;
  starting: boolean;
  onRunNow: () => void;
  saving: boolean;
  onEnabledChange: (enabled: boolean) => void;
  /** Runs it every so often; also switches a cron job back to that */
  onScheduleChange: (everyMinutes: number) => void;
  /** The cron schedule being edited; null when not editing one */
  cronDraft: CronDraft | null;
  onEditCron: () => void;
  onCronDraftChange: (draft: CronDraft) => void;
  onSaveCron: () => void;
  onCancelCron: () => void;
  /** Where to change a setting the job uses, if it has one */
  relatedLink: JobRelatedLink | null;
  /** False for platform viewers, who see the schedule but can't change or run it */
  canManage: boolean;
  backHref: string;
}

function runDuration(run: JobRunDto, nowMs: number): string {
  const end = run.finishedAt ? new Date(run.finishedAt).getTime() : nowMs;
  return formatDuration(Math.max(0, end - new Date(run.startedAt).getTime()));
}

const RUN_CELLS: SkeletonCell[] = [
  { label: 'Run', width: '6ch', hasSub: true },
  { label: 'Status', width: '86px', kind: 'pill' },
  { label: 'Started', width: '14ch', hasSub: true },
  { label: 'Took', width: '5ch' },
  { label: 'Result', width: '18ch' },
];

/** One platform job: its schedule, Run now, and every run it has made. */
export function JobDetailView({
  job,
  loading,
  error,
  onRetry,
  runs,
  runsLoading,
  page,
  totalPages,
  onPreviousPage,
  onNextPage,
  starting,
  onRunNow,
  saving,
  onEnabledChange,
  onScheduleChange,
  cronDraft,
  onEditCron,
  onCronDraftChange,
  onSaveCron,
  onCancelCron,
  relatedLink,
  canManage,
  backHref,
}: JobDetailViewProps) {
  const now = useNow(true);
  // The run whose full error is showing
  const [openRunId, setOpenRunId] = useState<number | null>(null);
  // UI-only: Run now starts real work, so it asks first
  const [confirmingRun, setConfirmingRun] = useState(false);

  const backLink = (
    <AppLink href={backHref} className={styles.backLink}>
      ← All jobs
    </AppLink>
  );

  if (!job) {
    return (
      <div className={styles.container}>
        {backLink}
        {loading ? (
          <DetailPageSkeleton
            label="Loading job..."
            main={[{ facts: 3 }, { boxHeight: '220px' }]}
            rail={[{ facts: 4, boxHeight: '38px' }]}
          />
        ) : (
          <LoadError message={error ?? 'This job could not be found.'} onRetry={onRetry} />
        )}
      </div>
    );
  }

  const running = Boolean(job.runningSince);
  const lastResult = formatJobResult(job.lastRun?.result ?? null);
  const isPreset = SCHEDULE_PRESETS.some((p) => p.everyMinutes === job.everyMinutes);
  const usesCron = cronDraft !== null || Boolean(job.cron);
  const draftDescription = cronDraft ? describeCron(cronDraft.cron) : null;
  const draftUnchanged =
    cronDraft !== null && cronDraft.cron.trim() === job.cron && cronDraft.timezone === job.timezone;

  return (
    <div className={styles.container}>
      {backLink}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{job.name}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>{job.description}</p>
      </div>

      <div className={styles.detailHeader}>
        {running ? (
          <JobStatusPill status="RUNNING" />
        ) : job.lastRun ? (
          <JobStatusPill status={job.lastRun.status} />
        ) : null}
        <span className={`${styles.notice} ${styles.noMargin}`}>
          {running && job.runningSince
            ? `Running for ${formatDuration(now - new Date(job.runningSince).getTime())}`
            : job.enabled
              ? `${jobScheduleLabel(job)} · next run ${formatUntil(job.nextRunAt, now)}`
              : 'Schedule disabled · manual only'}
        </span>
        {canManage && (
          <div className={styles.detailActions}>
            {confirmingRun ? (
              <>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={() => {
                    setConfirmingRun(false);
                    onRunNow();
                  }}
                >
                  Confirm run
                </button>
                <button type="button" className={styles.button} onClick={() => setConfirmingRun(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                disabled={running || starting}
                onClick={() => setConfirmingRun(true)}
              >
                {starting ? 'Starting...' : running ? 'Running...' : 'Run now'}
              </button>
            )}
          </div>
        )}
      </div>

      {relatedLink && (
        <div className={styles.callout}>
          <AppLink href={relatedLink.href}>{relatedLink.label}</AppLink>
        </div>
      )}

      <div className={styles.detailLayout}>
        <div className={styles.detailMain}>
        <section className={styles.panel} aria-labelledby="last-run-title">
          <h2 id="last-run-title" className={styles.sectionTitle}>
            Last run
          </h2>
          {job.lastRun ? (
            <dl className={styles.facts}>
              <dt>Started</dt>
              <dd>
                {formatDateTime(job.lastRun.startedAt)} · {runTriggerLabel(job.lastRun)}
              </dd>
              <dt>Took</dt>
              <dd>{runDuration(job.lastRun, now)}</dd>
              <dt>Result</dt>
              <dd>
                {job.lastRun.status === 'FAILED' ? (
                  <span className={styles.cellError}>{errorSummary(job.lastRun.error)}</span>
                ) : (
                  (lastResult ?? '–')
                )}
              </dd>
            </dl>
          ) : (
            <p className={`${styles.notice} ${styles.noMargin}`}>Never run.</p>
          )}
        </section>

        <section className={styles.noMargin} aria-labelledby="runs-title">
          <h2 id="runs-title" className={styles.sectionTitle}>
            Runs
          </h2>
          {!runsLoading && runs.length === 0 ? (
            <div className={styles.emptyState}>No runs yet.</div>
          ) : (
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Run</th>
                    <th scope="col">Status</th>
                    <th scope="col">Started</th>
                    <th scope="col">Took</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {runsLoading && runs.length === 0 && (
                    <SkeletonTableRows cells={RUN_CELLS} rows={4} subClassName={styles.cellSub} />
                  )}
                  {runs.map((run) => {
                    const result = formatJobResult(run.result);
                    const isOpen = openRunId === run.id;
                    return (
                      <Fragment key={run.id}>
                        <tr>
                          <td data-label="Run">
                            <span className={styles.cellMain}>#{run.id}</span>
                            <span className={styles.cellSub}>{runTriggerLabel(run)}</span>
                          </td>
                          <td data-label="Status">
                            <JobStatusPill status={run.status} />
                          </td>
                          <td data-label="Started">
                            <span className={styles.cellMain}>
                              {formatRelativeTime(run.startedAt, now)}
                            </span>
                            <span className={styles.cellSub}>{formatDateTime(run.startedAt)}</span>
                          </td>
                          <td data-label="Took">{runDuration(run, now)}</td>
                          <td data-label="Result">
                            {run.error ? (
                              <>
                                <span className={styles.cellError}>{errorSummary(run.error)}</span>
                                <button
                                  type="button"
                                  className={jobStyles.linkButton}
                                  aria-expanded={isOpen}
                                  onClick={() => setOpenRunId(isOpen ? null : run.id)}
                                >
                                  {isOpen ? 'Hide details' : 'Show details'}
                                </button>
                              </>
                            ) : (
                              (result ?? '–')
                            )}
                          </td>
                        </tr>
                        {isOpen && run.error && (
                          <tr>
                            <td colSpan={5}>
                              <pre className={styles.logPre}>{run.error}</pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <nav className={userStyles.pager} aria-label="Run pages">
              <button
                type="button"
                className={styles.button}
                disabled={page <= 1 || runsLoading}
                onClick={onPreviousPage}
              >
                Previous
              </button>
              <span className={userStyles.pagerStatus}>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className={styles.button}
                disabled={page >= totalPages || runsLoading}
                onClick={onNextPage}
              >
                Next
              </button>
            </nav>
          )}
        </section>
        </div>

        <aside className={styles.detailRail}>
        <section className={styles.panel} aria-labelledby="schedule-title">
          <h2 id="schedule-title" className={styles.sectionTitle}>
            Schedule
          </h2>
          {canManage && (
            <>
              <div className={jobStyles.scheduleFields}>
                <label className={styles.checkboxField}>
                  <input
                    type="checkbox"
                    checked={job.enabled}
                    disabled={saving}
                    onChange={(e) => onEnabledChange(e.target.checked)}
                  />
                  Run on a schedule
                </label>
              </div>

              <fieldset className={jobStyles.modeGroup} disabled={saving || !job.enabled}>
                <legend className={jobStyles.modeLegend}>Runs</legend>
                <label className={styles.checkboxField}>
                  <input
                    type="radio"
                    name="schedule-mode"
                    checked={!usesCron}
                    onChange={() => (job.cron ? onScheduleChange(job.everyMinutes) : onCancelCron())}
                  />
                  Fixed interval
                </label>
                <label className={styles.checkboxField}>
                  <input type="radio" name="schedule-mode" checked={usesCron} onChange={onEditCron} />
                  Cron schedule
                </label>
              </fieldset>

              {!usesCron && (
                <div className={jobStyles.scheduleFields}>
                  <label className={styles.field}>
                    How often
                    <select
                      className={styles.select}
                      value={job.everyMinutes}
                      disabled={saving || !job.enabled}
                      onChange={(e) => onScheduleChange(Number(e.target.value))}
                    >
                      {!isPreset && (
                        <option value={job.everyMinutes}>{scheduleLabel(job.everyMinutes)}</option>
                      )}
                      {SCHEDULE_PRESETS.map((preset) => (
                        <option key={preset.everyMinutes} value={preset.everyMinutes}>
                          {preset.label}
                          {preset.everyMinutes === job.defaultEveryMinutes ? ' (default)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {usesCron && !cronDraft && job.cron && (
                <div className={jobStyles.cronSummary}>
                  <div>
                    <span className={styles.cellMain}>{describeCron(job.cron) ?? job.cron}</span>
                    <span className={styles.cellSub}>
                      <code className={styles.mono}>{job.cron}</code> · {job.timezone ?? 'UTC'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={saving || !job.enabled}
                    onClick={onEditCron}
                  >
                    Edit
                  </button>
                </div>
              )}

              {cronDraft && (
                <form
                  className={jobStyles.cronEditor}
                  onSubmit={(e) => {
                    e.preventDefault();
                    onSaveCron();
                  }}
                >
                  <div className={jobStyles.cronPresets} role="group" aria-label="Common schedules">
                    {CRON_PRESETS.map((preset) => (
                      <button
                        key={preset.cron}
                        type="button"
                        className={`${jobStyles.cronPreset} ${
                          cronDraft.cron.trim() === preset.cron ? jobStyles.cronPresetActive : ''
                        }`}
                        onClick={() => onCronDraftChange({ ...cronDraft, cron: preset.cron })}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className={jobStyles.scheduleFields}>
                    <label className={styles.field}>
                      Cron expression
                      <input
                        className={`${styles.input} ${styles.mono}`}
                        value={cronDraft.cron}
                        onChange={(e) => onCronDraftChange({ ...cronDraft, cron: e.target.value })}
                        spellCheck={false}
                        autoComplete="off"
                        aria-describedby="cron-help"
                      />
                    </label>
                    <label className={styles.field}>
                      Timezone
                      <SearchableSelect
                        inputClassName={styles.select}
                        placeholder="Search timezones, e.g. New York"
                        value={cronDraft.timezone}
                        options={timezoneOptions(cronDraft.timezone).map((zone) => ({
                          value: zone,
                          // "America/New_York" is found by typing "new york"
                          label: zone.replace(/_/g, ' '),
                        }))}
                        emptyText="No timezones match"
                        onChange={(timezone) => onCronDraftChange({ ...cronDraft, timezone })}
                      />
                    </label>
                  </div>
                  <p id="cron-help" className={`${styles.notice} ${jobStyles.cronHelp}`}>
                    {draftDescription ? (
                      <>
                        <strong>{draftDescription}</strong> ({cronDraft.timezone})
                      </>
                    ) : (
                      <span className={styles.errorText}>Invalid cron expression.</span>
                    )}
                    <br />
                    Fields: minute, hour, day of month, month, day of week. At most every 15 minutes.
                  </p>
                  <div className={jobStyles.cronActions}>
                    <button
                      type="submit"
                      className={`${styles.button} ${styles.buttonPrimary}`}
                      disabled={saving || !draftDescription || draftUnchanged}
                    >
                      {saving ? 'Saving...' : 'Save schedule'}
                    </button>
                    <button type="button" className={styles.button} onClick={onCancelCron}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          <dl className={styles.facts}>
            {!canManage && (
              <>
                <dt>Runs</dt>
                <dd>{job.enabled ? jobScheduleLabel(job) : 'Off'}</dd>
              </>
            )}
            <dt>Next run</dt>
            <dd>
              {running
                ? 'After this run finishes'
                : job.enabled
                  ? `${formatDateTime(job.nextRunAt)} (${formatUntil(job.nextRunAt, now)})`
                  : 'Not scheduled'}
            </dd>
            {job.upcomingRuns.length > 1 && (
              <>
                <dt>After that</dt>
                <dd>{job.upcomingRuns.slice(1).map(formatDateTime).join(' · ')}</dd>
              </>
            )}
          </dl>
        </section>
        </aside>
      </div>
    </div>
  );
}
