'use client';

import type { GraderQueueStudentDto } from '@/lib/api/grader-queue.api';
import { useNow } from '@/app/components/grading-status/useNow';
import { SkeletonTableRows, type SkeletonCell } from '@/app/components/skeleton';
import { formatWaiting } from './graderDisplay';
import type { GraderFilterOption, GraderStudentList } from './types';
import styles from './GraderWorkspace.module.css';

const COLUMNS: SkeletonCell[] = [
  { label: 'Student', className: styles.cellName },
  { label: 'To grade', kind: 'pill', width: '76px', className: styles.cellStatus },
  { label: 'Oldest', width: '3ch', className: styles.cellExtra },
  { label: 'Graded', width: '16ch', className: styles.cellProgress },
];

export interface StudentsTableProps {
  students: GraderStudentList;
  /** Passed when the rows are from several courses, which then head them */
  courses?: GraderFilterOption[];
  onOpen: (student: GraderQueueStudentDto) => void;
}

/** One row per student, with how much of their work needs grading. The whole row opens it. */
export function StudentsTable({ students, courses, onOpen }: StudentsTableProps) {
  const now = useNow(false);
  const courseTitles = new Map(courses?.map(({ id, title }) => [id, title]));
  // The server sorts by course, so a course's rows are next to each other
  const groups: { courseId: number; title: string; rows: GraderQueueStudentDto[] }[] = [];
  for (const row of students.rows) {
    const last = groups[groups.length - 1];
    if (last?.courseId === row.courseId) last.rows.push(row);
    else groups.push({ courseId: row.courseId, title: courseTitles.get(row.courseId) ?? row.courseTitle, rows: [row] });
  }

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {COLUMNS.map(({ label, className }) => (
            <th key={label} scope="col" className={className}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      {students.loading ? (
        <tbody aria-busy="true">
          <SkeletonTableRows cells={COLUMNS} rows={10} />
        </tbody>
      ) : (
        groups.map((group) => (
          <tbody key={group.courseId}>
            {courses && (
              <tr className={styles.groupRow}>
                <th scope="rowgroup" colSpan={COLUMNS.length}>
                  {group.title}
                </th>
              </tr>
            )}
            {group.rows.map((row) => (
              <tr key={row.studentId} className={styles.row}>
                <td className={styles.cellName}>
                  <button type="button" className={styles.rowButton} onClick={() => onOpen(row)}>
                    {row.studentName}
                  </button>
                </td>
                <td className={styles.cellStatus}>
                  {row.needsGrading > 0 ? (
                    <span className={styles.waiting}>{row.needsGrading} to grade</span>
                  ) : (
                    <span className={styles.muted}>None</span>
                  )}
                </td>
                <td className={styles.cellExtra}>
                  {row.oldestWaitingAt && formatWaiting(row.oldestWaitingAt, now)}
                </td>
                <td className={styles.cellProgress}>
                  <span className={styles.progress}>
                    <span className={styles.meter} aria-hidden="true">
                      <span style={{ width: `${row.steps > 0 ? (row.graded / row.steps) * 100 : 0}%` }} />
                    </span>
                    {row.graded} of {row.steps} steps
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        ))
      )}
    </table>
  );
}
