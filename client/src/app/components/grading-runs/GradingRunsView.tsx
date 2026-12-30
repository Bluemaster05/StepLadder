'use client';

import { LoadingText, Skeleton, SkeletonTableRows, useRevealClass, type SkeletonCell } from '@/app/components/skeleton';
import { useEffect, useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import type { GradingHealthDto, GradingRunsSummaryDto } from '@/lib/api/grading-runs.api';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { SearchableSelect } from '@/app/components/searchable-select';
import { StudentHoverCard, type StudentCards } from '@/app/components/student-card';
import { DisabledReason, TIPS, TipText } from '@/app/components/tooltip';
import { RunStatusPill } from './RunStatusPill';
import {
  DEFAULT_RUN_FILTERS,
  RUN_RANGE_LABELS,
  RUN_RANGE_OPTIONS,
  RUN_STATUS_LABELS,
  RUN_STATUS_OPTIONS,
  RUN_TRIGGER_LABELS,
  RUN_TRIGGER_OPTIONS,
  formatDateTime,
  formatRelativeTime,
  formatScore,
  isRunActive,
  liveRunTimings,
  type GradingRunListItemDto,
  type GradingRunsFilters,
  type GradingStatus,
  type RunFilterOptions,
  type RunTimeRange,
} from './types';
import styles from './grading-runs.module.css';
import { LoadError } from '@/app/components/load-error';

const SEARCH_DEBOUNCE_MS = 400;

export interface GradingRunsViewProps {
  title: string;
  subtitle?: string;
  backLink?: { href: string; label: string } | null;
  /** Course and assignment come from the route, so their dropdowns are hidden. */
  fixedScope: boolean;
  archived?: boolean;
  filters: GradingRunsFilters;
  filterOptions: RunFilterOptions;
  onFiltersChange: (next: GradingRunsFilters) => void;
  health: GradingHealthDto | null;
  summary: GradingRunsSummaryDto | null;
  runs: GradingRunListItemDto[];
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  lastUpdatedAt: number | null;
  runHref: (runId: number) => string;
  studentCards: StudentCards;
  onRerunLatest?: (stepId: number) => void;
  rerunningStepId: number | null;
}

const RUN_CELLS: SkeletonCell[] = [
  { label: 'Run', width: '9ch', hasSub: true },
  { label: 'Status', width: '86px', kind: 'pill' },
  { label: 'Student', width: '16ch', hasSub: true },
  { label: 'Step', width: '26ch', hasSub: true },
  { label: 'Queued', width: '14ch', hasSub: true },
  { label: 'Wait', width: '5ch' },
  { label: 'Grading time', width: '5ch' },
  { label: 'Result', width: '10ch' },
];

function HealthStrip({
  health,
  lastUpdatedAt,
  nowMs,
}: {
  health: GradingHealthDto | null;
  lastUpdatedAt: number | null;
  nowMs: number;
}) {
  if (!health) return null;
  const active = health.queued + health.running > 0;
  const workers = health.workersOnline;

  return (
    <div className={styles.healthStrip} role="status">
      <span className={styles.healthItem}>
        {workers === null ? (
          <span className={styles.healthDown}>Redis unreachable — autograding is paused.</span>
        ) : workers === 0 ? (
          <span className={styles.healthDown}>No grading workers online</span>
        ) : (
          <span>
            {workers} grading worker{workers === 1 ? '' : 's'} online
          </span>
        )}
      </span>
      <span className={styles.healthItem}>
        {health.queued} queued
        {health.oldestQueuedAt &&
          ` (oldest waiting ${formatDuration(nowMs - new Date(health.oldestQueuedAt).getTime())})`}
      </span>
      <span className={styles.healthItem}>{health.running} running</span>
      {lastUpdatedAt !== null && (
        <span className={styles.healthMeta}>
          Updated {formatRelativeTime(new Date(lastUpdatedAt).toISOString(), nowMs)}
          {active ? ' · live' : ''}
        </span>
      )}
    </div>
  );
}

export function GradingRunsView({
  title,
  subtitle,
  backLink,
  fixedScope,
  archived = false,
  filters,
  filterOptions,
  onFiltersChange,
  health,
  summary,
  runs,
  loading,
  error,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
  lastUpdatedAt,
  runHref,
  studentCards,
  onRerunLatest,
  rerunningStepId,
}: GradingRunsViewProps) {
  // UI-only: the search box draft and which step's bulk re-run is awaiting confirmation
  const [studentDraft, setStudentDraft] = useState(filters.student);
  const [confirmStepId, setConfirmStepId] = useState<number | null>(null);

  // A search changed elsewhere (a sidebar link, Clear filters) replaces the draft, or the
  // draft would put the old search back
  const [appliedStudent, setAppliedStudent] = useState(filters.student);
  if (appliedStudent !== filters.student) {
    setAppliedStudent(filters.student);
    setStudentDraft(filters.student);
  }

  useEffect(() => {
    if (studentDraft === filters.student) return;
    const id = setTimeout(
      () => onFiltersChange({ ...filters, student: studentDraft }),
      SEARCH_DEBOUNCE_MS
    );
    return () => clearTimeout(id);
  }, [studentDraft, filters, onFiltersChange]);

  const anyActive =
    runs.some((r) => isRunActive(r.status)) ||
    (health !== null && health.queued + health.running > 0);
  const now = useNow(anyActive || lastUpdatedAt !== null);

  const set = (patch: Partial<GradingRunsFilters>) => onFiltersChange({ ...filters, ...patch });
  const toggleStatus = (status: GradingStatus) =>
    set({ status: filters.status === status ? null : status });

  // Platform admins see every course's runs, but can only open their own courses
  const ownCourseIds = new Set(filterOptions.courses.map((course) => course.id));
  const hasGradesPage = (run: GradingRunListItemDto) => !run.isStaffSubmission && ownCourseIds.has(run.courseId);

  const isFiltered =
    filters.stepId !== null ||
    filters.status !== null ||
    filters.trigger !== null ||
    filters.range !== DEFAULT_RUN_FILTERS.range ||
    filters.student !== '' ||
    !filters.includeStaff ||
    (!fixedScope && (filters.courseId !== null || filters.assignmentId !== null));

  const selectedStepId = filters.stepId;
  const selectedStepLabel =
    selectedStepId === null
      ? null
      : [
          fixedScope
            ? undefined
            : filterOptions.assignments.find((o) => o.id === filters.assignmentId)?.label,
          filterOptions.steps.find((o) => o.id === selectedStepId)?.label ?? 'This step',
        ]
          .filter(Boolean)
          .join(' › ');

  const isFirstLoad = loading && runs.length === 0;
  const reveal = useRevealClass(isFirstLoad);
  const counts = summary?.counts;
  const counters: { status: GradingStatus; label: string; value: number | undefined }[] = [
    { status: 'QUEUED', label: 'Queued', value: counts?.queued },
    { status: 'RUNNING', label: 'Running', value: counts?.running },
    { status: 'GRADED', label: 'Graded', value: counts?.graded },
    { status: 'ERROR', label: 'Failed', value: counts?.error },
  ];

  return (
    <div className={styles.container}>
      {backLink && (
        <AppLink href={backLink.href} className={styles.backLink}>
          <span aria-hidden="true">←</span> {backLink.label}
        </AppLink>
      )}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>

      {archived && (
        <div className={styles.callout} role="status">
          This course is archived and read-only. Re-running grading is disabled.
        </div>
      )}

      {loading && !health ? (
        <div className={styles.healthStrip} aria-hidden="true">
          <Skeleton width="22ch" />
          <Skeleton width="9ch" />
          <Skeleton width="9ch" />
        </div>
      ) : (
        <HealthStrip health={health} lastUpdatedAt={lastUpdatedAt} nowMs={now} />
      )}

      <div className={styles.counters}>
        {counters.map((c) => (
          <button
            key={c.status}
            type="button"
            className={`${styles.counter} ${filters.status === c.status ? styles.counterActive : ''}`}
            onClick={() => toggleStatus(c.status)}
            aria-pressed={filters.status === c.status}
            title={`Show only ${c.label.toLowerCase()} runs`}
          >
            <span className={styles.counterValue}>
              <LoadingText loading={loading}>{c.value ?? '–'}</LoadingText>
            </span>
            <span className={styles.counterLabel}>{c.label}</span>
          </button>
        ))}
        <div className={styles.counter}>
          <span className={styles.counterValue}>
            <LoadingText loading={loading} width="4ch">
              {summary?.medianQueueWaitMs != null ? formatDuration(summary.medianQueueWaitMs) : '–'}
            </LoadingText>
          </span>
          <span className={styles.counterLabel}>Median wait</span>
        </div>
        <div className={styles.counter}>
          <span className={styles.counterValue}>
            <LoadingText loading={loading} width="4ch">
              {summary?.medianDurationMs != null ? formatDuration(summary.medianDurationMs) : '–'}
            </LoadingText>
          </span>
          <span className={styles.counterLabel}>Median grading time</span>
        </div>
      </div>

      {summary && summary.failingSteps.length > 0 && (
        <section className={styles.section} aria-labelledby="failing-steps-title">
          <h2 id="failing-steps-title" className={styles.sectionTitle}>
            Failing steps
          </h2>
          <div className={styles.failingList}>
            {summary.failingSteps.map((step) => {
              const rate = Math.round((step.failedRuns / step.totalRuns) * 100);
              return (
                <div key={step.stepId} className={styles.failingRow}>
                  <div className={styles.failingText}>
                    <span className={styles.failingWhere}>
                      {fixedScope
                        ? `Step ${step.stepOrder}`
                        : `${step.courseTitle} › ${step.assignmentTitle} › Step ${step.stepOrder}`}
                    </span>
                    <span>
                      <span className={styles.failingRate}>
                        {step.failedRuns} of {step.totalRuns} runs failed ({rate}%)
                      </span>
                      {step.topError && (
                        <span className={styles.failingError}> · top error: {step.topError}</span>
                      )}
                    </span>
                  </div>
                  <div className={styles.failingActions}>
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() =>
                        set({
                          courseId: step.courseId,
                          assignmentId: step.assignmentId,
                          stepId: step.stepId,
                          status: 'ERROR',
                        })
                      }
                    >
                      Show failed runs
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="runs-title">
        <h2 id="runs-title" className={styles.sectionTitle}>
          Runs
        </h2>

        <div className={styles.filters}>
          {!fixedScope && (
            <>
              <label className={styles.field}>
                Course
                <SearchableSelect
                  inputClassName={styles.select}
                  placeholder="Search courses"
                  value={filters.courseId === null ? '' : String(filters.courseId)}
                  allOption={{ value: '', label: 'All courses' }}
                  options={filterOptions.courses.map((o) => ({ value: String(o.id), label: o.label }))}
                  emptyText="No courses match"
                  onChange={(next) =>
                    set({ courseId: next ? Number(next) : null, assignmentId: null, stepId: null })
                  }
                />
              </label>
              <label className={styles.field}>
                Assignment
                <DisabledReason reason={filters.courseId === null ? TIPS.chooseCourseFirst : null} block>
                  <SearchableSelect
                    inputClassName={styles.select}
                    placeholder="Search assignments"
                    value={filters.assignmentId === null ? '' : String(filters.assignmentId)}
                    disabled={filters.courseId === null}
                    allOption={{ value: '', label: 'All assignments' }}
                    options={filterOptions.assignments.map((o) => ({ value: String(o.id), label: o.label }))}
                    emptyText="No assignments match"
                    onChange={(next) => set({ assignmentId: next ? Number(next) : null, stepId: null })}
                  />
                </DisabledReason>
              </label>
            </>
          )}
          <label className={styles.field}>
            Step
            <DisabledReason reason={filters.assignmentId === null ? TIPS.chooseAssignmentFirst : null} block>
              <select
                className={styles.select}
                value={filters.stepId ?? ''}
                disabled={filters.assignmentId === null}
                onChange={(e) => set({ stepId: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">All steps</option>
                {filterOptions.steps.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </DisabledReason>
          </label>
          <label className={styles.field}>
            Status
            <select
              className={styles.select}
              value={filters.status ?? ''}
              onChange={(e) =>
                set({ status: RUN_STATUS_OPTIONS.find((s) => s === e.target.value) ?? null })
              }
            >
              <option value="">Any status</option>
              {RUN_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {RUN_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Trigger
            <select
              className={styles.select}
              value={filters.trigger ?? ''}
              onChange={(e) =>
                set({ trigger: RUN_TRIGGER_OPTIONS.find((t) => t === e.target.value) ?? null })
              }
            >
              <option value="">Any trigger</option>
              {RUN_TRIGGER_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {RUN_TRIGGER_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Time
            <select
              className={styles.select}
              value={filters.range}
              onChange={(e) =>
                set({
                  range:
                    RUN_RANGE_OPTIONS.find((r): r is RunTimeRange => r === e.target.value) ??
                    DEFAULT_RUN_FILTERS.range,
                })
              }
            >
              {RUN_RANGE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {RUN_RANGE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Student
            <input
              type="search"
              className={styles.input}
              placeholder="Search by name or email"
              value={studentDraft}
              onChange={(e) => setStudentDraft(e.target.value)}
            />
          </label>
          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={filters.includeStaff}
              onChange={(e) => set({ includeStaff: e.target.checked })}
            />
            Include staff submissions
          </label>
          {isFiltered && (
            <button
              type="button"
              className={styles.clearFilters}
              onClick={() => {
                setStudentDraft('');
                onFiltersChange({
                  ...DEFAULT_RUN_FILTERS,
                  courseId: fixedScope ? filters.courseId : null,
                  assignmentId: fixedScope ? filters.assignmentId : null,
                });
              }}
            >
              Clear filters
            </button>
          )}
        </div>

        {selectedStepId !== null && onRerunLatest && !archived && (
          <div className={styles.stepRerun}>
            <div className={styles.failingRow}>
              <div className={styles.failingText}>
                <span className={styles.failingWhere}>{selectedStepLabel}</span>
                <span className={styles.failingError}>
                  Re-runs each student&apos;s latest submission with the current grader without using
                  attempts. New results replace existing grades.
                </span>
              </div>
              <div className={styles.failingActions}>
                {confirmStepId === selectedStepId ? (
                  <>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonPrimary}`}
                      disabled={rerunningStepId === selectedStepId}
                      onClick={() => {
                        setConfirmStepId(null);
                        onRerunLatest(selectedStepId);
                      }}
                    >
                      Re-run each student&apos;s latest submission
                    </button>
                    <button type="button" className={styles.button} onClick={() => setConfirmStepId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={styles.button}
                    disabled={rerunningStepId === selectedStepId}
                    onClick={() => setConfirmStepId(selectedStepId)}
                  >
                    {rerunningStepId === selectedStepId ? 'Re-queuing...' : 'Re-run latest'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {!isFirstLoad && error ? (
          <LoadError message={error} onRetry={onRetry} />
        ) : !isFirstLoad && runs.length === 0 ? (
          <div className={styles.emptyState}>
            {isFiltered ? 'No runs match these filters.' : 'No grading runs in this time range yet.'}
          </div>
        ) : (
          <div className={styles.tableWrapper} aria-busy={isFirstLoad}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Status</th>
                  <th scope="col">Student</th>
                  <th scope="col">Step</th>
                  <th scope="col">Queued</th>
                  <th scope="col">Wait</th>
                  <th scope="col">Grading time</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody className={reveal}>
                {isFirstLoad && <SkeletonTableRows cells={RUN_CELLS} rows={8} subClassName={styles.cellSub} />}
                {runs.map((run) => {
                  const timings = liveRunTimings(run, now);
                  const score = formatScore(run.finalScore, run.stepPoints);
                  return (
                    <tr key={run.id}>
                      <td data-label="Run">
                        <AppLink href={runHref(run.id)} className={styles.rowLink} isRow>
                          <span className={styles.cellMain}>#{run.id}</span>
                        </AppLink>
                        <span className={styles.cellSub}>
                          {run.trigger === 'RETRY_AFTER_CRASH' ? (
                            <TipText tip={TIPS.retryAfterCrash}>{RUN_TRIGGER_LABELS[run.trigger]}</TipText>
                          ) : (
                            RUN_TRIGGER_LABELS[run.trigger]
                          )}
                          {run.runNumber > 1 ? ` · run ${run.runNumber}` : ''}
                        </span>
                      </td>
                      <td data-label="Status">
                        <RunStatusPill
                          status={run.status}
                          queuePosition={run.queuePosition}
                          queuedAt={run.queuedAt}
                          nowMs={now}
                        />
                      </td>
                      <td data-label="Student">
                        <span className={styles.cellMain}>
                          {hasGradesPage(run) ? (
                            <StudentHoverCard
                              courseId={run.courseId}
                              studentId={run.studentId}
                              name={run.studentName || run.studentEmail}
                              email={run.studentEmail}
                              courseTitle={run.courseTitle}
                              cards={studentCards}
                            />
                          ) : (
                            run.studentName || run.studentEmail
                          )}
                          {run.isStaffSubmission && (
                            <TipText tip={TIPS.staffSubmission} className={styles.staffTag}>
                              staff
                            </TipText>
                          )}
                        </span>
                        {run.studentName && <span className={styles.cellSub}>{run.studentEmail}</span>}
                      </td>
                      <td data-label="Step">
                        <span className={styles.cellMain}>Step {run.stepOrder}</span>
                        {!fixedScope && (
                          <span className={styles.cellSub}>
                            {run.courseTitle} › {run.assignmentTitle}
                          </span>
                        )}
                        {run.graderChanged && (
                          <span className={styles.cellSub}>
                            <TipText tip={TIPS.olderGrader}>older grader</TipText>
                          </span>
                        )}
                      </td>
                      <td data-label="Queued">
                        <span className={styles.cellMain}>{formatRelativeTime(run.queuedAt, now)}</span>
                        <span className={styles.cellSub}>{formatDateTime(run.queuedAt)}</span>
                      </td>
                      <td data-label="Wait">{formatDuration(timings.queueWaitMs)}</td>
                      <td data-label="Grading time">{timings.durationMs === null ? '–' : formatDuration(timings.durationMs)}</td>
                      <td data-label="Result">
                        {run.status === 'ERROR' ? (
                          <span className={styles.cellError}>{run.errorReason ?? 'Failed'}</span>
                        ) : score ? (
                          <span>{score}</span>
                        ) : (
                          <span className={styles.cellSub}>–</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && (
          <div className={styles.loadMore}>
            <button type="button" className={styles.button} onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading...' : 'Load more runs'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
