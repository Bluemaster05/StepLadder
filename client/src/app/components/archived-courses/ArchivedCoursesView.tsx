'use client';

import { Skeleton, SkeletonRegion, useRevealClass, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import { Pager, usePagedList } from '@/app/components/pager';
import { AssignmentHeader } from '../assignment/AssignmentHeader';
import type { ArchivedCourseItem } from './types';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import styles from './ArchivedCourses.module.css';

const COURSES_PAGE_SIZE = 20;
/** Fewer than this are quicker to read than to search */
const SEARCH_FROM = 5;

export interface ArchivedCoursesViewProps {
  courses: ArchivedCourseItem[];
  loading: boolean;
  /** Set when the list could not be loaded */
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  /** The course being unarchived, if any */
  busyCourseId: number | null;
  onUnarchive: (courseId: number) => void;
}

export function ArchivedCoursesView({ courses, loading, error, onRetry, busyCourseId, onUnarchive }: ArchivedCoursesViewProps) {
  const reveal = useRevealClass(loading);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matching = courses.filter(
    (course) => !query || `${course.title} ${course.details}`.toLowerCase().includes(query)
  );
  const { pageItems, pager, listRef } = usePagedList(matching, { pageSize: COURSES_PAGE_SIZE, resetKey: query });

  return (
    <div className={`${assignmentStyles.page} ${styles.page} ${pageWidth.narrow}`}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="My courses"
          courseTitle=""
          title="Archived courses"
          meta="Read-only and hidden from active course lists. All course data is preserved."
        />

        {courses.length > SEARCH_FROM && (
          <input
            type="search"
            className={styles.search}
            placeholder="Search by course or term"
            aria-label="Search archived courses"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}

        <div className={`${styles.list} ${reveal}`} ref={listRef}>
          {error ? (
            <LoadError message={error} onRetry={onRetry} />
          ) : loading ? (
            <SkeletonRegion label="Loading archived courses…">
              {skeletonRows(3).map((row) => (
                <div key={row} className={`${assignmentStyles.stepCard} ${styles.row}`} style={skeletonOrder(row)}>
                  <div className={styles.heading}>
                    <span className={styles.title}>
                      <Skeleton width={`${12 + row * 3}ch`} />
                    </span>
                    <p className={styles.meta}>
                      <Skeleton width="min(36ch, 100%)" />
                    </p>
                  </div>
                  <div className={styles.actions}>
                    <Skeleton variant="pill" width="62px" height="32px" />
                    <Skeleton variant="pill" width="96px" height="32px" />
                  </div>
                </div>
              ))}
            </SkeletonRegion>
          ) : courses.length === 0 ? (
            <div className={assignmentStyles.notice}>No archived courses</div>
          ) : matching.length === 0 ? (
            <div className={assignmentStyles.notice}>No archived courses match your search.</div>
          ) : (
            pageItems.map((course) => (
              <div key={course.id} className={`${assignmentStyles.stepCard} ${styles.row}`}>
                <div className={styles.heading}>
                  <AppLink href={course.href} className={styles.title}>
                    {course.title}
                  </AppLink>
                  <p className={styles.meta}>{[course.details, course.archivedText].filter(Boolean).join(' · ')}</p>
                </div>
                <div className={styles.actions}>
                  <AppLink href={course.href} className={styles.button}>
                    Open
                  </AppLink>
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
        <Pager {...pager} label="Archived course pages" />
      </div>
    </div>
  );
}
