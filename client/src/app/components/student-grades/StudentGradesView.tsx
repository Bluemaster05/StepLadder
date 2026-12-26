'use client';

import { StepCardSkeletons } from '@/app/components/assignment/AssignmentSkeletons';
import { LoadingText, Skeleton, useRevealClass } from '@/app/components/skeleton';
import { useMemo } from 'react';
import { AppLink } from '@/app/components/app-link';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { rosterInitials } from '@/app/components/students/types';
import { InfoTip, TIPS } from '@/app/components/tooltip';
import { AssignmentGradeRow } from './AssignmentGradeRow';
import {
  summarizeGrades,
  type StudentGradesViewProps,
  type StudentOverviewItem,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import panelStyles from '@/app/components/dashboard/DashboardPanels.module.css';
import styles from './StudentGradesView.module.css';
import { LoadError } from '@/app/components/load-error';

/** One student's grades in one course: every assignment, opening to its steps and attempts. */
export function StudentGradesView({
  rolePrefix,
  courseId,
  courseTitle = '',
  courseLabel = '',
  archived = false,
  studentId,
  studentName,
  studentEmail,
  assignments,
  loading,
  loadError,
  onRetry,
  expandedAssignmentIds,
  expandedStepIds,
  onToggleAssignment,
  onToggleStep,
  onOverrideStepGrade,
  onOverrideAssignmentGrade,
  onOverrideStepAttempts,
  onOverrideAssignmentDueDate,
  onBrowseFiles,
}: StudentGradesViewProps) {
  const reveal = useRevealClass(loading);
  const studentItem: StudentOverviewItem = useMemo(
    () => ({
      id: studentId,
      name: studentName,
      email: studentEmail,
      completedSteps: 0,
      totalSteps: 0,
      progressPercent: 0,
      isComplete: false,
      isStarted: false,
      pointsEarned: 0,
      gradeOverride: null,
      dueDateOverride: null,
      totalPoints: 0,
    }),
    [studentId, studentName, studentEmail]
  );

  const summary = useMemo(() => summarizeGrades(assignments), [assignments]);
  const rosterHref = `/${rolePrefix}/courses/${courseId}/students`;
  const share = (count: number) =>
    assignments.length > 0 ? `${(count / assignments.length) * 100}%` : '0%';

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel="Grade overview"
          courseTitle={courseTitle}
          isLoading={loading}
          title={studentName || (loading ? '' : 'Student')}
          meta={
            loading
              ? undefined
              : [studentEmail, courseLabel].filter(Boolean).join(' · ') || undefined
          }
          actions={archived ? <span className={assignmentStyles.heroBadge}>Archived</span> : undefined}
        />

        {archived && (
          <p className={assignmentStyles.archivedNotice} role="status">
            {rolePrefix === 'teacher'
              ? 'This course is archived and read-only. Grade overrides are disabled.'
              : 'This course is archived and read-only.'}
          </p>
        )}

        <div className={`${assignmentStyles.sectionHead} ${styles.sectionHead}`}>
          <span className={panelStyles.statLabel}>
            <h2 className={assignmentStyles.sectionTitle}>Assignments</h2>
            <InfoTip label="Scores">{TIPS.keptGrade}</InfoTip>
          </span>
          {(loading || assignments.length > 0) && (
            <span className={assignmentStyles.sectionCount}>
              <LoadingText loading={loading} width="15ch">
                {summary.completed} of {assignments.length} complete
              </LoadingText>
            </span>
          )}
        </div>

        <div className={`${assignmentStyles.stepsList} ${reveal}`}>
          {loading ? (
            <StepCardSkeletons label="Loading grades…" count={6} marker="none" hasProgress />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : assignments.length === 0 ? (
            <div className={assignmentStyles.notice}>This course has no assignments yet.</div>
          ) : (
            assignments.map((assignment) => (
              <AssignmentGradeRow
                key={assignment.id}
                assignment={assignment}
                student={studentItem}
                isExpanded={expandedAssignmentIds.has(assignment.id)}
                onToggle={() => onToggleAssignment(assignment.id)}
                expandedStepIds={expandedStepIds}
                onToggleStep={(stepId) => onToggleStep(assignment.id, stepId)}
                onOverrideStepGrade={
                  onOverrideStepGrade && ((stepId, grade) => onOverrideStepGrade(assignment.id, stepId, grade))
                }
                onOverrideAssignmentGrade={
                  onOverrideAssignmentGrade && ((grade) => onOverrideAssignmentGrade(assignment.id, grade))
                }
                onOverrideStepAttempts={
                  onOverrideStepAttempts &&
                  ((stepId, extraAttempts) => onOverrideStepAttempts(assignment.id, stepId, extraAttempts))
                }
                onOverrideAssignmentDueDate={
                  onOverrideAssignmentDueDate && ((dueDate) => onOverrideAssignmentDueDate(assignment.id, dueDate))
                }
                rolePrefix={rolePrefix}
                courseId={courseId}
                onBrowseFiles={onBrowseFiles}
              />
            ))
          )}
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Student">
          <div className={styles.person}>
            {loading ? (
              <Skeleton variant="circle" width="44px" />
            ) : (
              <span className={styles.avatar} aria-hidden="true">
                {rosterInitials(studentName || studentEmail || '?')}
              </span>
            )}
            <div>
              <p className={styles.personName}>
                <LoadingText loading={loading} width="14ch">
                  {studentName || 'Student'}
                </LoadingText>
              </p>
              {(loading || studentEmail) && (
                <p className={styles.personEmail}>
                  <LoadingText loading={loading} width="22ch">
                    {studentEmail}
                  </LoadingText>
                </p>
              )}
            </div>
          </div>
          <div className={styles.linkList}>
            <AppLink href={rosterHref} className={styles.railLink}>
              Back to roster →
            </AppLink>
            <AppLink href={`/${rolePrefix}/courses/${courseId}`} className={styles.railLink}>
              Course page →
            </AppLink>
          </div>
        </section>

        <section className={assignmentStyles.panel} aria-label="Progress">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Progress</h2>
          </div>
          <div className={assignmentStyles.bigStat}>
            <span className={assignmentStyles.bigNumber}>
              <LoadingText loading={loading} width="2ch">
                {summary.completed}
              </LoadingText>
            </span>
            <span className={assignmentStyles.bigLabel}>
              <LoadingText loading={loading} width="24ch">
                of {assignments.length} assignments complete
              </LoadingText>
            </span>
          </div>
          <div className={assignmentStyles.progressBar} aria-hidden="true">
            <span className={assignmentStyles.progressDone} style={{ width: share(summary.completed) }} />
            <span className={assignmentStyles.progressActive} style={{ width: share(summary.inProgress) }} />
          </div>
          <div className={assignmentStyles.legend}>
            <p className={assignmentStyles.legendRow}>
              <span className={`${assignmentStyles.legendDot} ${assignmentStyles.dotDone}`} aria-hidden="true" />
              Completed
              <span className={assignmentStyles.legendValue}><LoadingText loading={loading}>{summary.completed}</LoadingText></span>
            </p>
            <p className={assignmentStyles.legendRow}>
              <span className={`${assignmentStyles.legendDot} ${assignmentStyles.dotActive}`} aria-hidden="true" />
              In progress
              <InfoTip label="In progress">{TIPS.inProgress}</InfoTip>
              <span className={assignmentStyles.legendValue}><LoadingText loading={loading}>{summary.inProgress}</LoadingText></span>
            </p>
            <p className={assignmentStyles.legendRow}>
              <span className={`${assignmentStyles.legendDot} ${assignmentStyles.dotIdle}`} aria-hidden="true" />
              Not started
              <span className={assignmentStyles.legendValue}><LoadingText loading={loading}>{summary.notStarted}</LoadingText></span>
            </p>
          </div>
        </section>
      </aside>
    </div>
  );
}
