'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { AppLink } from '@/app/components/app-link';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { LoadError } from '@/app/components/load-error';
import { Pager, ShowMore } from '@/app/components/pager';
import type { StudentCards } from '@/app/components/student-card';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GraderStudentView } from './GraderStudentView';
import { GraderToolbar } from './GraderToolbar';
import { StudentsTable } from './StudentsTable';
import { SubmissionsTable } from './SubmissionsTable';
import type { GraderFilterOption, GraderQueue, GraderView } from './types';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './GraderWorkspace.module.css';

export interface GraderWorkspaceProps {
  courseLabel: string;
  courseTitle: string;
  meta: string;
  archived?: boolean;
  queue: GraderQueue;
  /** The grader for every course passes these; they add the course filter and column */
  courses?: GraderFilterOption[];
  /** Graders covering several assignments pass these; they add the assignment filter and sort */
  assignments?: (GraderFilterOption & { courseId?: number })[];
  gradingRunsHref?: string;
  courseGraderHref?: string;
  backLink?: { href: string; label: string };
  /** Everything is for one step, so there is no step filter */
  isSingleStep?: boolean;
  /** Whether any step is graded by hand, which is what live mode shows */
  hasManualSteps?: boolean;
  /** The course and assignment in the header haven't loaded yet */
  headerLoading?: boolean;
  /** Left out until it's known which grades pages the user can open */
  studentCards?: StudentCards;
  /** Similarity flags on a step's work, shown inside its card */
  similarity?: (item: GraderQueueItemDto, readOnly: boolean) => ReactNode;
  onBrowseFiles?: BrowseSubmissionFiles;
}

export const VIEW_LABELS: Record<GraderView, string> = {
  'needs-grading': 'Needs grading',
  students: 'Students',
  graded: 'Graded',
};

/** The grader: lists of submissions and students, and the page of the student that is open. */
export function GraderWorkspace({
  courseLabel,
  courseTitle,
  meta,
  archived = false,
  queue,
  courses,
  assignments,
  gradingRunsHref,
  courseGraderHref,
  backLink,
  isSingleStep = false,
  hasManualSteps = true,
  headerLoading = false,
  studentCards,
  similarity,
  onBrowseFiles,
}: GraderWorkspaceProps) {
  const { view, submissions, students, student } = queue;

  // Closing a student goes back to the same place in the list
  const listScroll = useRef(0);
  const isStudentOpen = student !== null;
  const wasStudentOpen = useRef(isStudentOpen);
  useEffect(() => {
    if (wasStudentOpen.current && !isStudentOpen) window.scrollTo(0, listScroll.current);
    wasStudentOpen.current = isStudentOpen;
  }, [isStudentOpen]);
  const rememberScroll = () => {
    listScroll.current = window.scrollY;
  };

  const archivedNotice = archived && (
    <p className={assignmentStyles.archivedNotice} role="status">
      This course is archived and read-only. Grading is disabled.
    </p>
  );

  if (student) {
    return (
      <div className={`${assignmentStyles.page} ${pageWidth.full}`}>
        <div className={styles.studentPage}>
          <GraderStudentView
            student={student}
            backLabel={VIEW_LABELS[view]}
            courseTitle={courses?.find((course) => course.id === student.work?.courseId)?.title}
            readOnly={archived}
            studentCards={studentCards}
            similarity={similarity}
            onBrowseFiles={onBrowseFiles}
            notice={archivedNotice}
          />
        </div>
      </div>
    );
  }

  const { filters } = queue;
  const hasFilters =
    filters.search.trim() !== '' ||
    filters.courseFilter !== null ||
    filters.assignmentFilter !== null ||
    filters.stepFilter !== null;
  const total = view === 'graded' ? submissions.totals.graded : submissions.totals.needsGrading;

  return (
    <div className={`${assignmentStyles.page} ${pageWidth.full}`}>
      <div className={styles.fullWidth}>
        {backLink && (
          <AppLink href={backLink.href} className={styles.backLink}>
            <span aria-hidden="true">←</span> {backLink.label}
          </AppLink>
        )}

        <AssignmentHeader
          courseLabel={courseLabel}
          courseTitle={courseTitle}
          isLoading={headerLoading}
          title="Grader"
          meta={meta}
          actions={
            archived || gradingRunsHref || courseGraderHref ? (
              <span className={styles.headerLinks}>
                {archived && <span className={assignmentStyles.heroBadge}>Archived</span>}
                {courseGraderHref && (
                  <AppLink href={courseGraderHref} className={styles.headerLink}>
                    All assignments
                  </AppLink>
                )}
                {gradingRunsHref && (
                  <AppLink href={gradingRunsHref} className={styles.headerLink}>
                    Grading runs
                  </AppLink>
                )}
              </span>
            ) : undefined
          }
        />

        {archivedNotice}

        <GraderToolbar
          queue={queue}
          courses={courses}
          assignments={assignments}
          isSingleStep={isSingleStep}
          canGoLive={hasManualSteps && !archived}
        />

        {view === 'students' ? (
          students.error ? (
            <LoadError message={students.error} onRetry={students.onRetry} />
          ) : !students.loading && students.rows.length === 0 ? (
            <p className={styles.empty}>{hasFilters ? 'No students match your filters.' : 'No students yet.'}</p>
          ) : (
            <>
              <StudentsTable
                students={students}
                courses={courses}
                onOpen={(row) => {
                  rememberScroll();
                  queue.onOpenStudent(row);
                }}
              />
              <Pager
                page={students.page}
                totalPages={students.totalPages}
                pageSize={students.pageSize}
                total={students.total}
                onPageChange={(page) => {
                  students.onPageChange(page);
                  window.scrollTo(0, 0);
                }}
                label="Student pages"
                disabled={students.loading}
              />
            </>
          )
        ) : submissions.error ? (
          <LoadError message={submissions.error} onRetry={submissions.onRetry} />
        ) : !submissions.loading && submissions.rows.length === 0 && !submissions.hasMore ? (
          <p className={styles.empty}>
            {hasFilters
              ? 'No submissions match your filters.'
              : view === 'graded'
                ? 'No graded submissions yet.'
                : submissions.live
                  ? 'Nothing needs grading. New submissions will appear automatically.'
                  : 'Nothing needs grading.'}
          </p>
        ) : (
          <>
            <SubmissionsTable
              view={view}
              submissions={submissions}
              courses={courses}
              assignmentTitles={Boolean(assignments)}
              hasSteps={!isSingleStep}
              gradingTimelines={queue.gradingTimelines}
              onOpen={(row) => {
                rememberScroll();
                submissions.onOpen(row);
              }}
            />
            {submissions.hasMore && (
              <ShowMore onClick={submissions.onLoadMore} loading={submissions.loadingMore}>
                {`Load more (${submissions.rows.length} of ${total})`}
              </ShowMore>
            )}
          </>
        )}
      </div>
    </div>
  );
}
