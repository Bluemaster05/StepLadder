'use client';

import { StepCardSkeletons } from '@/app/components/assignment/AssignmentSkeletons';
import { LoadingText, useRevealClass } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { StaffDetailsPanel } from '@/app/components/assignment/AssignmentRail';
import { assignmentCourseLabels } from '@/app/components/assignment/types';
import { Pager, usePagedList } from '@/app/components/pager';
import { InfoTip, TIPS } from '@/app/components/tooltip';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { StudentGradeRow } from './StudentGradeRow';
import {
  studentProgressStatus,
  type GradeOverviewRolePrefix,
  type StepProgressStatus,
  type StudentOverviewItem,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import panelStyles from '@/app/components/dashboard/DashboardPanels.module.css';
import styles from './ProgressOverview.module.css';
import { LoadError } from '@/app/components/load-error';

const STUDENTS_PAGE_SIZE = 25;

type StatusFilter = 'All' | StepProgressStatus;

const FILTERS: StatusFilter[] = ['All', 'Completed', 'In progress', 'Not started'];

export interface GradeOverviewViewProps {
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
  assignment: AssignmentResponseDto | null;
  archived?: boolean;
  stepCount: number;
  today: Date | null;
  totalPossiblePoints: number;
  students: StudentOverviewItem[];
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  expandedStudentIds: Set<number>;
  expandedStepIds: Set<string>;
  onToggleStudent: (studentId: number) => void;
  onToggleStep: (studentId: number, stepId: number) => void;
  /** Left out for TAs, who can't override grades, attempts or due dates. Null removes the override. */
  onOverrideStepGrade?: (studentId: number, stepId: number, grade: number | null) => Promise<string | null>;
  onOverrideAssignmentGrade?: (studentId: number, grade: number | null) => Promise<string | null>;
  onOverrideStepAttempts?: (studentId: number, stepId: number, extraAttempts: number | null) => Promise<string | null>;
  onOverrideAssignmentDueDate?: (studentId: number, dueDate: string | null) => Promise<string | null>;
  onBrowseFiles?: BrowseSubmissionFiles;
}

export type ProgressOverviewViewProps = GradeOverviewViewProps;

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function GradeOverviewView({
  rolePrefix,
  courseId,
  assignmentId,
  assignment,
  archived = false,
  stepCount,
  today,
  totalPossiblePoints,
  students,
  loading,
  loadError,
  onRetry,
  expandedStudentIds,
  expandedStepIds,
  onToggleStudent,
  onToggleStep,
  onOverrideStepGrade,
  onOverrideAssignmentGrade,
  onOverrideStepAttempts,
  onOverrideAssignmentDueDate,
  onBrowseFiles,
}: GradeOverviewViewProps) {
  const reveal = useRevealClass(loading);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  const { label, title } = assignmentCourseLabels(assignment);
  const baseHref = `/${rolePrefix}/courses/${courseId}/assignments/${assignmentId}`;

  const countFor = (status: StepProgressStatus) =>
    students.filter((student) => studentProgressStatus(student) === status).length;
  const completed = countFor('Completed');
  const inProgress = countFor('In progress');
  const notStarted = countFor('Not started');

  const percentOfClass = (count: number) =>
    students.length > 0 ? Math.round((count / students.length) * 100) : 0;
  const totalEarned = students.reduce((sum, student) => sum + student.pointsEarned, 0);
  const averageScore = students.length > 0 ? totalEarned / students.length : 0;

  const query = search.trim().toLowerCase();
  const visibleStudents = [...students]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter(
      (student) =>
        (statusFilter === 'All' || studentProgressStatus(student) === statusFilter) &&
        (!query ||
          student.name.toLowerCase().includes(query) ||
          student.email.toLowerCase().includes(query))
    );

  const { pageItems, pager, listRef } = usePagedList(visibleStudents, {
    pageSize: STUDENTS_PAGE_SIZE,
    resetKey: `${statusFilter} ${query}`,
  });

  const stats = [
    { label: 'Students', value: students.length, sub: `${stepCount} steps per student` },
    { label: 'Completed', value: completed, sub: `${percentOfClass(completed)}% of class` },
    {
      label: 'In progress',
      value: inProgress,
      sub: `${percentOfClass(inProgress)}% of class`,
      info: TIPS.inProgress,
    },
    { label: 'Not started', value: notStarted, sub: `${percentOfClass(notStarted)}% of class` },
  ];

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel={label}
          courseTitle={title}
          isLoading={loading}
          title="Progress overview"
          meta={
            loading
              ? undefined
              : [assignment?.title, plural(stepCount, 'step'), plural(totalPossiblePoints, 'point')]
                  .filter(Boolean)
                  .join(' · ')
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

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          {stats.map((stat) => (
            <div key={stat.label} className={panelStyles.statCard}>
              <div className={panelStyles.statTop}>
                <span className={panelStyles.statLabel}>
                  {stat.label}
                  {stat.info && <InfoTip label={stat.label}>{stat.info}</InfoTip>}
                </span>
              </div>
              <p className={panelStyles.statValue}>
                <LoadingText loading={loading}>{loadError ? '—' : stat.value}</LoadingText>
              </p>
              <p className={panelStyles.statSub}>
                <LoadingText loading={loading} width="12ch">
                  {stat.sub}
                </LoadingText>
              </p>
            </div>
          ))}
        </section>

        <div className={assignmentStyles.sectionHead}>
          <span className={panelStyles.statLabel}>
            <h2 className={assignmentStyles.sectionTitle}>Students</h2>
            <InfoTip label="Scores">{TIPS.keptGrade}</InfoTip>
          </span>
        </div>

        <div className={styles.filters}>
          <input
            type="search"
            className={styles.search}
            placeholder="Search by name or email"
            aria-label="Search students"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className={styles.chips} role="group" aria-label="Filter by status">
            {FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                className={`${styles.chip} ${statusFilter === filter ? styles.chipActive : ''}`}
                aria-pressed={statusFilter === filter}
                onClick={() => setStatusFilter(filter)}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className={`${assignmentStyles.stepsList} ${reveal}`} ref={listRef}>
          {loading ? (
            <StepCardSkeletons label="Loading student progress overview..." count={8} marker="avatar" />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : students.length === 0 ? (
            <div className={assignmentStyles.notice}>No students enrolled in this course.</div>
          ) : visibleStudents.length === 0 ? (
            <div className={assignmentStyles.notice}>No students match your search.</div>
          ) : (
            pageItems.map((student) => (
              <StudentGradeRow
                key={student.id}
                student={student}
                baseDueDate={assignment?.due_date ?? null}
                isExpanded={expandedStudentIds.has(student.id)}
                onToggle={() => onToggleStudent(student.id)}
                expandedStepIds={expandedStepIds}
                onToggleStep={(stepId) => onToggleStep(student.id, stepId)}
                onOverrideStepGrade={
                  onOverrideStepGrade && ((stepId, grade) => onOverrideStepGrade(student.id, stepId, grade))
                }
                onOverrideAssignmentGrade={
                  onOverrideAssignmentGrade && ((grade) => onOverrideAssignmentGrade(student.id, grade))
                }
                onOverrideStepAttempts={
                  onOverrideStepAttempts &&
                  ((stepId, extraAttempts) => onOverrideStepAttempts(student.id, stepId, extraAttempts))
                }
                onOverrideAssignmentDueDate={
                  onOverrideAssignmentDueDate && ((dueDate) => onOverrideAssignmentDueDate(student.id, dueDate))
                }
                rolePrefix={rolePrefix}
                courseId={courseId}
                assignmentId={assignmentId}
                onBrowseFiles={onBrowseFiles}
              />
            ))
          )}
        </div>
        <Pager {...pager} label="Student pages" />
      </div>

      <aside className={assignmentStyles.rail}>
        <section className={assignmentStyles.panel} aria-label="Class progress">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Class progress</h2>
          </div>
          <p className={assignmentStyles.bigStat}>
            <span className={assignmentStyles.bigNumber}>
              <LoadingText loading={loading} width="6ch">
                {completed} of {students.length}
              </LoadingText>
            </span>
            <span className={assignmentStyles.bigLabel}>students</span>
          </p>
          <p className={assignmentStyles.panelNote}>
            <LoadingText loading={loading} width="28ch">
              {percentOfClass(completed)}% have completed every step
            </LoadingText>
          </p>
          <div className={assignmentStyles.progressBar}>
            <span className={assignmentStyles.progressDone} style={{ width: `${percentOfClass(completed)}%` }} />
            <span className={assignmentStyles.progressActive} style={{ width: `${percentOfClass(inProgress)}%` }} />
          </div>
          <div className={assignmentStyles.divider} />
          <p className={styles.statRow}>
            <span className={panelStyles.statLabel}>
              Average score
              <InfoTip label="Average score">{TIPS.averageScore}</InfoTip>
            </span>
            <span className={styles.statValue}>
              <LoadingText loading={loading} width="7ch">
                {Math.round(averageScore * 10) / 10} / {totalPossiblePoints}
              </LoadingText>
            </span>
          </p>
        </section>

        <section className={assignmentStyles.panel} aria-label="Grading">
          <div className={assignmentStyles.panelHead}>
            <h2 className={assignmentStyles.panelTitle}>Grading</h2>
          </div>
          <AppLink href={`${baseHref}/grader`} className={assignmentStyles.primaryLink}>
            Grade submissions
          </AppLink>
          <AppLink href={`${baseHref}/grading-runs`} className={assignmentStyles.panelLink}>
            View grading runs →
          </AppLink>
        </section>

        <StaffDetailsPanel
          loading={loading}
          assignment={assignment}
          today={today}
          totalPoints={totalPossiblePoints}
          stepCount={stepCount}
          backHref={baseHref}
        />
      </aside>
    </div>
  );
}

export const ProgressOverviewView = GradeOverviewView;
