'use client';

import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import type { GradingTimeline } from '@/app/components/grading-status';
import { useNow } from '@/app/components/grading-status/useNow';
import { SkeletonTableRows, type SkeletonCell } from '@/app/components/skeleton';
import { TIPS, TipText } from '@/app/components/tooltip';
import {
  buildQueueGroups,
  formatShortDate,
  formatWaiting,
  graderItemStatus,
  rowStep,
  stepLabel,
} from './graderDisplay';
import type { GraderFilterOption, GraderSubmissionList, GraderView } from './types';
import styles from './GraderWorkspace.module.css';

export interface SubmissionsTableProps {
  view: GraderView;
  submissions: GraderSubmissionList;
  courses?: GraderFilterOption[];
  /** The rows are from several assignments */
  assignmentTitles: boolean;
  /** The rows are from several steps */
  hasSteps: boolean;
  gradingTimelines: Record<number, GradingTimeline>;
  onOpen: (item: GraderQueueItemDto) => void;
}

/** One row per student and step. The whole row opens it. */
export function SubmissionsTable({
  view,
  submissions,
  courses,
  assignmentTitles,
  hasSteps,
  gradingTimelines,
  onOpen,
}: SubmissionsTableProps) {
  const isGraded = view === 'graded';
  // New rows come in while live, and how long they have waited is all they show of it
  const now = useNow(submissions.live);
  const courseTitles = new Map(courses?.map(({ id, title }) => [id, title]));
  const courseOf = (item: GraderQueueItemDto) => courseTitles.get(item.courseId) ?? item.courseTitle;
  const groups = buildQueueGroups(
    submissions.rows,
    submissions.sortBy,
    assignmentTitles
      ? (item) => (courses ? `${courseOf(item)} · ${item.assignmentTitle}` : item.assignmentTitle)
      : null
  );

  const columns: (SkeletonCell & { isShown: boolean })[] = [
    { label: isGraded ? 'Grade' : 'Waiting', kind: 'pill', width: '56px', className: styles.cellStatus, isShown: true },
    { label: 'Student', className: styles.cellName, isShown: true },
    { label: 'Step', className: styles.cellStep, isShown: hasSteps },
    { label: 'Assignment', className: styles.cellAssignment, isShown: assignmentTitles },
    { label: 'Course', className: styles.cellCourse, isShown: Boolean(courses) },
    { label: 'Attempts', width: '2ch', className: styles.cellExtra, isShown: true },
    { label: 'Submitted', width: '6ch', className: styles.cellExtra, isShown: true },
  ];
  const shown = columns.filter((column) => column.isShown);

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {shown.map(({ label, className }) => (
            <th key={label} scope="col" className={className}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      {submissions.loading ? (
        <tbody aria-busy="true">
          <SkeletonTableRows cells={shown} rows={10} />
        </tbody>
      ) : (
        groups.map((group) => (
          <tbody key={group.key}>
            {group.label && (
              <tr className={styles.groupRow}>
                <th scope="rowgroup" colSpan={shown.length}>
                  {group.label}
                </th>
              </tr>
            )}
            {group.items.map((item) => {
              const status = graderItemStatus(item, gradingTimelines[item.latest.id]);
              return (
                <tr key={item.solutionId} className={styles.row}>
                  <td className={styles.cellStatus}>
                    {status.variant === 'plain' ? (
                      <span className={styles.waiting}>{formatWaiting(item.latest.createdAt, now)}</span>
                    ) : (
                      <StepStatusPill status={status} />
                    )}
                  </td>
                  <td className={styles.cellName}>
                    <button type="button" className={styles.rowButton} onClick={() => onOpen(item)}>
                      {item.studentName}
                    </button>
                    {item.isStaffSubmission && (
                      <TipText tip={TIPS.staffSubmission} className={styles.staffTag} focusable={false}>
                        staff
                      </TipText>
                    )}
                  </td>
                  {hasSteps && <td className={styles.cellStep}>{stepLabel(rowStep(item))}</td>}
                  {assignmentTitles && <td className={styles.cellAssignment}>{item.assignmentTitle}</td>}
                  {courses && <td className={styles.cellCourse}>{courseOf(item)}</td>}
                  <td className={styles.cellExtra}>{item.attemptCount}</td>
                  <td className={styles.cellExtra}>{formatShortDate(item.latest.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        ))
      )}
    </table>
  );
}
