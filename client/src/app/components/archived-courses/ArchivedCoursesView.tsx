'use client';

import Link from 'next/link';
import { AssignmentHeader } from '../assignment/AssignmentHeader';
import type { ArchivedCourseItem } from './types';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import styles from './ArchivedCourses.module.css';

export interface ArchivedCoursesViewProps {
  courses: ArchivedCourseItem[];
  loading: boolean;
  /** Set when the list could not be loaded */
  error: string | null;
  /** The course being unarchived, if any */
  busyCourseId: number | null;
  onUnarchive: (courseId: number) => void;
}

export function ArchivedCoursesView({ courses, loading, error, busyCourseId, onUnarchive }: ArchivedCoursesViewProps) {
  return (
    <div className={`${assignmentStyles.page} ${styles.page} ${pageWidth.narrow}`}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="My courses"
          courseTitle=""
          title="Archived courses"
          meta="Archived courses are hidden from your course lists. Their assignments and submissions are kept."
        />

        <div className={styles.list}>
          {error ? (
            <div className={assignmentStyles.notice} role="alert">
              {error}
            </div>
          ) : loading ? (
            <div className={assignmentStyles.notice}>Loading archived courses…</div>
          ) : courses.length === 0 ? (
            <div className={assignmentStyles.notice}>No archived courses</div>
          ) : (
            courses.map((course) => (
              <div key={course.id} className={`${assignmentStyles.stepCard} ${styles.row}`}>
                <div className={styles.heading}>
                  <Link href={course.href} className={styles.title}>
                    {course.title}
                  </Link>
                  <p className={styles.meta}>{[course.details, course.archivedText].filter(Boolean).join(' · ')}</p>
                </div>
                <div className={styles.actions}>
                  <Link href={course.href} className={styles.button}>
                    Open
                  </Link>
                  {course.canUnarchive && (
                    <button
                      type="button"
                      className={styles.button}
                      onClick={() => onUnarchive(course.id)}
                      disabled={busyCourseId !== null}
                    >
                      {busyCourseId === course.id ? 'Unarchiving…' : 'Unarchive'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
