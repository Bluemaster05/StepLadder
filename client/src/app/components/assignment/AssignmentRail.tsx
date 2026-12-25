'use client';

import { AppLink } from '@/app/components/app-link';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { GradeOverride } from '@/app/components/grade-override';
import type { DueDateOverride } from '@/app/components/student-override';
import { InfoTip, TIPS } from '@/app/components/tooltip';
import { openDateText } from '@/app/components/dashboard/types';
import { StepStatusPill } from './StepCard';
import {
  closingNote,
  countCompletedSteps,
  formatStepNumber,
  opensAt,
  type AssignmentOverview,
  type StepDisplayItem,
  type StepRunSummary,
  type StepStatusDisplay,
} from './types';
import styles from './AssignmentPage.module.css';

const RUN_STATUS: Record<StepRunSummary['status'], StepStatusDisplay> = {
  running: { label: 'Running', variant: 'active' },
  completed: { label: 'Completed', variant: 'done' },
  'needs-retry': { label: 'Needs retry', variant: 'error' },
};

const VISIBLE_RUNS = 2;

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function formatDueTime(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function isDueToday(due: Date | null, today: Date | null): boolean {
  return Boolean(due && today && isSameDay(due, today));
}

function dueEyebrow(due: Date | null, today: Date | null): string {
  return isDueToday(due, today) ? 'Due today' : 'Due';
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function percent(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export interface StaffProgressPanelProps {
  overview: AssignmentOverview;
  href?: string;
}

export function StaffProgressPanel({ overview, href }: StaffProgressPanelProps) {
  const { studentCount, completed, inProgress, notStarted } = overview;
  const total = studentCount ?? 0;

  return (
    <section className={styles.panel} aria-label="Progress overview">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Progress overview</h2>
      </div>
      <p className={styles.bigStat}>
        <span className={styles.bigNumber}>
          {studentCount === null ? '—' : `${completed} of ${total}`}
        </span>
        <span className={styles.bigLabel}>students</span>
      </p>
      <p className={styles.panelNote}>{Math.round(percent(completed, total))}% have completed every step</p>
      <div className={styles.progressBar}>
        <span className={styles.progressDone} style={{ width: `${percent(completed, total)}%` }} />
        <span className={styles.progressActive} style={{ width: `${percent(inProgress, total)}%` }} />
      </div>
      <div className={styles.legend}>
        <p className={styles.legendRow}>
          <i className={`${styles.legendDot} ${styles.dotDone}`} aria-hidden="true" />
          Completed <span className={styles.legendValue}>{completed}</span>
        </p>
        <p className={styles.legendRow}>
          <i className={`${styles.legendDot} ${styles.dotActive}`} aria-hidden="true" />
          In progress
          <InfoTip label="In progress">{TIPS.inProgress}</InfoTip>
          <span className={styles.legendValue}>{inProgress}</span>
        </p>
        <p className={styles.legendRow}>
          <i className={`${styles.legendDot} ${styles.dotIdle}`} aria-hidden="true" />
          Not started <span className={styles.legendValue}>{notStarted}</span>
        </p>
      </div>
      {href && (
        <AppLink href={href} className={styles.panelLink}>
          View student progress →
        </AppLink>
      )}
    </section>
  );
}

export interface StaffGradingPanelProps {
  runs: StepRunSummary[];
  steps: StepDisplayItem[];
  graderHref?: string;
  gradingRunsHref?: string;
  needsGradingCount: number;
}

export function StaffGradingPanel({
  runs,
  steps,
  graderHref,
  gradingRunsHref,
  needsGradingCount,
}: StaffGradingPanelProps) {
  return (
    <section className={styles.panel} aria-label="Grading runs">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Grading runs</h2>
      </div>
      {graderHref && (
        <AppLink
          href={graderHref}
          className={styles.primaryLink}
          aria-label={
            needsGradingCount > 0
              ? `Grade submissions, ${needsGradingCount} require grading`
              : 'Grade submissions'
          }
        >
          Grade submissions
          {needsGradingCount > 0 && <span className={styles.primaryCount}>{needsGradingCount}</span>}
        </AppLink>
      )}
      {runs.length === 0 && <p className={styles.panelNote}>No grading runs yet</p>}
      {runs.slice(0, VISIBLE_RUNS).map((run) => {
        const step = steps.find((s) => s.id === run.stepId);
        return (
          <div key={run.stepId} className={styles.runRow}>
            <div className={styles.runTop}>
              <span>
                Step {formatStepNumber(run.stepOrder)}
                {step?.title ? ` · ${step.title}` : ''}
              </span>
              <StepStatusPill status={RUN_STATUS[run.status]} />
            </div>
            <p className={styles.runSub}>
              {run.processed} of {plural(run.total, 'submission')} processed
            </p>
          </div>
        );
      })}
      {gradingRunsHref && (
        <AppLink href={gradingRunsHref} className={styles.panelLink}>
          View all grading runs →
        </AppLink>
      )}
    </section>
  );
}

export interface StaffSimilarityPanelProps {
  href: string;
  /** Flags waiting for review; null until it's known */
  openCount: number | null;
}

export function StaffSimilarityPanel({ href, openCount }: StaffSimilarityPanelProps) {
  return (
    <section className={styles.panel} aria-label="Similarity">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Similarity</h2>
      </div>
      <p className={styles.bigStat}>
        <span className={styles.bigNumber}>{openCount ?? '—'}</span>
        <span className={styles.bigLabel}>open {openCount === 1 ? 'flag' : 'flags'}</span>
      </p>
      <AppLink href={href} className={styles.panelLink}>
        View similar submissions →
      </AppLink>
    </section>
  );
}

/** When the assignment opens, until it does. */
function OpensDetail({ assignment, note }: { assignment: AssignmentResponseDto | null; note?: string }) {
  const openDate = opensAt(assignment);
  if (!openDate) return null;
  return (
    <div className={styles.detailGroup}>
      <p className={styles.detailEyebrow}>Opens</p>
      <p className={styles.detailValue}>{openDateText(openDate)}</p>
      {note && <p className={styles.detailSub}>{note}</p>}
    </div>
  );
}

export interface StaffDetailsPanelProps {
  assignment: AssignmentResponseDto | null;
  today: Date | null;
  totalPoints: number;
  stepCount: number;
  onEditSettings?: () => void;
  /** Adds a link back to the assignment page. */
  backHref?: string;
}

export function StaffDetailsPanel({
  assignment,
  today,
  totalPoints,
  stepCount,
  onEditSettings,
  backHref,
}: StaffDetailsPanelProps) {
  const due = assignment?.due_date ? new Date(assignment.due_date) : null;

  return (
    <section className={styles.panel} aria-label="Assignment details">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Assignment details</h2>
      </div>
      <OpensDetail
        assignment={assignment}
        note={
          assignment?.beforeOpen === 'HIDE_STEPS' ? 'Steps hidden until then' : 'Hidden from students until then'
        }
      />
      <div className={styles.detailGroup}>
        <p className={`${styles.detailEyebrow} ${isDueToday(due, today) ? styles.detailDueToday : styles.detailDue}`}>
          {dueEyebrow(due, today)}
        </p>
        <p className={styles.detailValue}>
          {due
            ? `${due.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${formatDueTime(due)}`
            : 'No due date'}
        </p>
        {closingNote(assignment) && <p className={styles.detailSub}>{closingNote(assignment)}</p>}
      </div>
      <div className={styles.detailGroup}>
        <p className={styles.detailEyebrow}>Total points</p>
        <p className={styles.detailValue}>
          {plural(totalPoints, 'point')} · {plural(stepCount, 'step')}
        </p>
      </div>
      {onEditSettings && (
        <button type="button" className={styles.panelLink} onClick={onEditSettings}>
          Edit assignment settings →
        </button>
      )}
      {backHref && (
        <AppLink href={backHref} className={styles.panelLink}>
          Back to assignment →
        </AppLink>
      )}
    </section>
  );
}

export interface StudentProgressPanelProps {
  steps: StepDisplayItem[];
  /** The step to work on next, or null when there is nothing to do right now. */
  next: StepDisplayItem | null;
  onSelectStep?: (step: StepDisplayItem) => void;
}

export function StudentProgressPanel({ steps, next, onSelectStep }: StudentProgressPanelProps) {
  const completed = countCompletedSteps(steps);
  const remaining = steps.length - completed;
  const progress = Math.round(percent(completed, steps.length));

  return (
    <section className={styles.panel} aria-label="Your progress">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Your progress</h2>
      </div>
      <p className={styles.bigStat}>
        <span className={styles.bigNumber}>
          {completed} of {steps.length}
        </span>
        <span className={styles.bigLabel}>steps complete</span>
      </p>
      <div
        className={styles.progressBar}
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={styles.progressDone} style={{ width: `${progress}%` }} />
      </div>
      <p className={styles.panelNote}>
        {progress}% complete · {plural(remaining, 'step')} remaining
      </p>
      {next && (
        <>
          <div className={styles.divider} />
          {onSelectStep ? (
            <button
              type="button"
              className={styles.continueAction}
              onClick={() => onSelectStep(next)}
            >
              <span className={styles.continueLabel}>Next up · Step {formatStepNumber(next.order)}</span>
              <span className={styles.continueTitle}>{next.title || `Step ${next.order}`}</span>
            </button>
          ) : (
            <>
              <p className={styles.continueLabel}>Next up · Step {formatStepNumber(next.order)}</p>
              <p className={styles.continueTitle}>{next.title || `Step ${next.order}`}</p>
            </>
          )}
        </>
      )}
    </section>
  );
}

export interface StudentDetailsPanelProps {
  assignment: AssignmentResponseDto | null;
  today: Date | null;
  pointsEarned: number;
  /** Set when the teacher replaced the assignment's grade. */
  gradeOverride: GradeOverride | null;
  /** Set when the teacher gave this student a custom due date. */
  dueDateOverride?: DueDateOverride | null;
  totalPoints: number;
  courseText: string;
}

export function StudentDetailsPanel({
  assignment,
  today,
  pointsEarned,
  gradeOverride,
  dueDateOverride = null,
  totalPoints,
  courseText,
}: StudentDetailsPanelProps) {
  const effectiveDueStr = dueDateOverride?.dueDate ?? assignment?.due_date ?? null;
  const due = effectiveDueStr ? new Date(effectiveDueStr) : null;
  const originalDue = dueDateOverride?.originalDueDate
    ? new Date(dueDateOverride.originalDueDate)
    : null;

  return (
    <section className={styles.panel} aria-label="Assignment details">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Assignment details</h2>
      </div>
      <OpensDetail assignment={assignment} />
      <div className={styles.detailGroup}>
        <p className={`${styles.detailEyebrow} ${isDueToday(due, today) ? styles.detailDueToday : styles.detailDue}`}>
          {dueEyebrow(due, today)}
        </p>
        <p className={styles.detailValue}>
          {due
            ? due.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
            : 'No due date'}
        </p>
        {due && <p className={styles.detailSub}>{formatDueTime(due)}</p>}
        {dueDateOverride && (
          <p className={styles.detailSub}>
            {originalDue
              ? `Extended · Originally ${originalDue.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
              : 'Set by your instructor'}
          </p>
        )}
        {closingNote(assignment) && <p className={styles.detailSub}>{closingNote(assignment)}</p>}
      </div>
      {/* The points come from the steps, which are hidden until it opens */}
      {!opensAt(assignment) && (
        <div className={styles.detailGroup}>
          <p className={styles.detailEyebrow}>Total points</p>
          <p className={styles.detailValue}>
            {gradeOverride?.grade ?? pointsEarned} / {plural(totalPoints, 'point')}
          </p>
          {gradeOverride && (
            <p className={styles.detailSub}>
              Set by your instructor · Originally {pointsEarned}
            </p>
          )}
        </div>
      )}
      {courseText && (
        <div className={styles.detailGroup}>
          <p className={styles.detailEyebrow}>Course</p>
          <p className={styles.detailValue}>{courseText}</p>
        </div>
      )}
    </section>
  );
}
