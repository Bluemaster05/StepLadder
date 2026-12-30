'use client';

import { useState, type ReactNode } from 'react';
import { AppLink } from '@/app/components/app-link';
import { formatDuration, formatStatusDuration, useNow } from '@/app/components/grading-status';
import { LoadError } from '@/app/components/load-error';
import { Pager, usePagedList } from '@/app/components/pager';
import { LoadingText, SkeletonTableRows, useRevealClass, type SkeletonCell } from '@/app/components/skeleton';
import { StudentHoverCard, type StudentCards } from '@/app/components/student-card';
import { RunStatusPill } from './RunStatusPill';
import {
  LIVE_STAGES,
  LIVE_STAGE_LABELS,
  liveStageOf,
  matchesStudent,
  sortLiveSubmissions,
  type LiveCooldown,
  type LiveStage,
  type LiveSubmission,
} from './liveGrading';
import { formatRelativeTime, formatScore } from './types';
import styles from './grading-runs.module.css';

const PAGE_SIZE = 25;

export interface LiveGradingViewProps {
  courseId: number;
  courseTitle?: string;
  assignmentTitle?: string;
  assignmentHref: string;
  archived?: boolean;
  /** Null until the first answer. */
  submissions: LiveSubmission[] | null;
  cooldowns: LiveCooldown[];
  /** Server clock minus this browser's, so countdowns end when the server says. */
  clockOffsetMs: number;
  error: string | null;
  onRetry: () => void;
  runHref: (runId: number) => string;
  studentCards: StudentCards;
  /** Submissions being started, by id. */
  startingIds: ReadonlySet<number>;
  onStartGrading: (submissionId: number) => void;
  /** Cooldowns being reset, by the submission they follow. */
  resettingIds: ReadonlySet<number>;
  onResetCooldown: (cooldown: LiveCooldown) => void;
}

const SUBMISSION_CELLS: SkeletonCell[] = [
  { label: 'Student', width: '16ch', hasSub: true },
  { label: 'Step', width: '14ch', hasSub: true },
  { label: 'Status', width: '96px', kind: 'pill' },
  { label: 'Submitted', width: '10ch' },
  { label: 'Result', width: '8ch' },
  { label: '', width: '84px', kind: 'button', className: styles.actionCell },
];

const COOLDOWN_CELLS: SkeletonCell[] = [
  { label: 'Student', width: '16ch', hasSub: true },
  { label: 'Step', width: '14ch', hasSub: true },
  { label: 'Latest attempt', width: '86px', kind: 'pill' },
  { label: 'Can submit in', width: '8ch' },
  { label: '', width: '124px', kind: 'button', className: styles.actionCell },
];

interface LiveTableProps {
  headings: string[];
  cells: SkeletonCell[];
  loading: boolean;
  /** What to say instead of the table when it has no rows. */
  emptyText: string | null;
  children: ReactNode;
}

function LiveTable({ headings, cells, loading, emptyText, children }: LiveTableProps) {
  const reveal = useRevealClass(loading);
  if (!loading && emptyText) return <div className={styles.emptyState}>{emptyText}</div>;
  return (
    <div className={styles.tableWrapper} aria-busy={loading}>
      <table className={`${styles.table} ${styles.liveTable}`}>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
            <th scope="col" aria-label="Actions" />
          </tr>
        </thead>
        <tbody className={reveal}>
          {loading ? <SkeletonTableRows cells={cells} rows={4} subClassName={styles.cellSub} /> : children}
        </tbody>
      </table>
    </div>
  );
}

/** What the autograder is doing with an assignment's submissions right now, and who has to wait. */
export function LiveGradingView({
  courseId,
  courseTitle,
  assignmentTitle,
  assignmentHref,
  archived = false,
  submissions,
  cooldowns,
  clockOffsetMs,
  error,
  onRetry,
  runHref,
  studentCards,
  startingIds,
  onStartGrading,
  resettingIds,
  onResetCooldown,
}: LiveGradingViewProps) {
  const [stage, setStage] = useState<LiveStage | null>(null);
  const [search, setSearch] = useState('');
  const loading = submissions === null;
  const nowMs = useNow(!loading) + clockOffsetMs;

  const all = submissions ?? [];
  const found = all.filter((item) => matchesStudent(item, search));
  const shown = sortLiveSubmissions(
    stage === null ? found : found.filter((item) => liveStageOf(item, nowMs) === stage),
    nowMs
  );
  // One that ran out since the last refresh is over
  const waiting = cooldowns.filter((item) => new Date(item.endsAt).getTime() > nowMs);
  const shownWaiting = waiting.filter((item) => matchesStudent(item, search));

  const {
    listRef: submissionListRef,
    pageItems: submissionRows,
    pager: submissionPager,
  } = usePagedList(shown, { pageSize: PAGE_SIZE, resetKey: `${stage ?? ''}|${search}` });
  const {
    listRef: cooldownListRef,
    pageItems: cooldownRows,
    pager: cooldownPager,
  } = usePagedList(shownWaiting, { pageSize: PAGE_SIZE, resetKey: search });

  const student = (item: LiveSubmission | LiveCooldown) => (
    <td data-label="Student">
      <span className={styles.cellMain}>
        <StudentHoverCard
          courseId={courseId}
          studentId={item.studentId}
          name={item.studentName || item.studentEmail}
          email={item.studentEmail}
          courseTitle={courseTitle ?? ''}
          cards={studentCards}
        />
      </span>
      {item.studentName && <span className={styles.cellSub}>{item.studentEmail}</span>}
    </td>
  );
  const step = (item: LiveSubmission | LiveCooldown) => (
    <td data-label="Step">
      <span className={styles.cellMain}>Step {item.stepOrder}</span>
      {item.stepTitle && <span className={styles.cellSub}>{item.stepTitle}</span>}
    </td>
  );

  if (loading && error) {
    return (
      <div className={styles.container}>
        <LoadError message={error} onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppLink href={assignmentHref} className={styles.backLink}>
        <span aria-hidden="true">←</span> Back to {assignmentTitle ?? 'assignment'}
      </AppLink>

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Live grading</h1>
        </div>
        <p className={styles.subtitle}>
          <LoadingText loading={!courseTitle || !assignmentTitle} width="30ch">
            {courseTitle} › {assignmentTitle}
          </LoadingText>
        </p>
      </div>

      {archived && (
        <div className={styles.callout} role="status">
          This course is archived and read-only.
        </div>
      )}

      <div className={styles.counters}>
        {LIVE_STAGES.map((option) => (
          <button
            key={option}
            type="button"
            className={`${styles.counter} ${stage === option ? styles.counterActive : ''}`}
            onClick={() => setStage(stage === option ? null : option)}
            aria-pressed={stage === option}
          >
            <span className={styles.counterValue}>
              <LoadingText loading={loading}>
                {all.filter((item) => liveStageOf(item, nowMs) === option).length}
              </LoadingText>
            </span>
            <span className={styles.counterLabel}>{LIVE_STAGE_LABELS[option]}</span>
          </button>
        ))}
      </div>

      <div className={styles.filters}>
        <label className={styles.field}>
          Student
          <input
            type="search"
            className={`${styles.input} ${styles.liveSearch}`}
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      <section className={styles.section} aria-labelledby="live-submissions-title" ref={submissionListRef}>
        <h2 id="live-submissions-title" className={styles.sectionTitle}>
          Submissions
        </h2>
        <LiveTable
          headings={['Student', 'Step', 'Status', 'Submitted', 'Result']}
          cells={SUBMISSION_CELLS}
          loading={loading}
          emptyText={
            shown.length > 0
              ? null
              : all.length > 0
                ? 'No submissions match these filters.'
                : 'No active submissions.'
          }
        >
          {submissionRows.map((item) => {
            // COPY-AUDIT: claude-opus
            const timing = item.isOnHold ? 'On hold: grader check needed' : formatStatusDuration({ ...item }, nowMs);
            const itemStage = liveStageOf(item, nowMs);
            return (
              <tr key={item.submissionId}>
                {student(item)}
                {step(item)}
                <td data-label="Status">
                  <RunStatusPill status={item.status} queuedAt={item.queuedAt} nowMs={nowMs} />
                  {timing && <span className={styles.cellSub}>{timing}</span>}
                </td>
                <td data-label="Submitted">{formatRelativeTime(item.submittedAt, nowMs)}</td>
                <td data-label="Result">
                  {item.status === 'ERROR' ? (
                    <span className={styles.cellError}>{item.errorReason ?? 'Failed'}</span>
                  ) : (
                    (itemStage === 'done' && formatScore(item.grade, item.stepPoints)) || (
                      <span className={styles.cellSub}>–</span>
                    )
                  )}
                </td>
                <td data-label="" className={styles.actionCell}>
                  {itemStage === 'scheduled' && !archived ? (
                    <button
                      type="button"
                      className={styles.button}
                      disabled={startingIds.has(item.submissionId)}
                      onClick={() => onStartGrading(item.submissionId)}
                      aria-label={`Run now for ${item.studentName || item.studentEmail}, step ${item.stepOrder}`}
                    >
                      {startingIds.has(item.submissionId) ? 'Starting…' : 'Run now'}
                    </button>
                  ) : (
                    itemStage !== 'scheduled' &&
                    item.runId !== null && (
                      <AppLink href={runHref(item.runId)} className={styles.rowLink} isRow>
                        View run
                      </AppLink>
                    )
                  )}
                </td>
              </tr>
            );
          })}
        </LiveTable>
        <Pager {...submissionPager} label="Submission pages" />
      </section>

      <section className={styles.section} aria-labelledby="live-cooldowns-title" ref={cooldownListRef}>
        <h2 id="live-cooldowns-title" className={styles.sectionTitle}>
          Resubmission cooldowns
        </h2>
        <LiveTable
          headings={['Student', 'Step', 'Latest attempt', 'Can submit in']}
          cells={COOLDOWN_CELLS}
          loading={loading}
          emptyText={
            shownWaiting.length > 0
              ? null
              : waiting.length > 0
                ? 'No students match this search.'
                : 'No active cooldowns.'
          }
        >
          {cooldownRows.map((item) => (
            <tr key={item.submissionId}>
              {student(item)}
              {step(item)}
              <td data-label="Latest attempt">
                <RunStatusPill status={item.status} queuedAt={item.queuedAt} nowMs={nowMs} />
              </td>
              <td data-label="Can submit in">{formatDuration(new Date(item.endsAt).getTime() - nowMs)}</td>
              <td data-label="" className={styles.actionCell}>
                {!archived && (
                  <button
                    type="button"
                    className={styles.button}
                    disabled={resettingIds.has(item.submissionId)}
                    onClick={() => onResetCooldown(item)}
                    aria-label={`Reset cooldown for ${item.studentName || item.studentEmail}, step ${item.stepOrder}`}
                  >
                    {resettingIds.has(item.submissionId) ? 'Resetting…' : 'Reset cooldown'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </LiveTable>
        <Pager {...cooldownPager} label="Cooldown pages" />
      </section>
    </div>
  );
}
