'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import type { GradingTimeline } from '@/app/components/grading-status';
import { StepDivider } from './StepDivider';
import { AssignmentGraderSubmissionCard } from './AssignmentGraderSubmissionCard';
import {
  isSubmissionGraded,
  type GraderRolePrefix,
  type GraderFilterTab,
  type NeedsGradingSortOption,
  type GradeDraft,
  type StepSubmissionItem,
  type StudentInfo,
} from './types';
import styles from './AssignmentGraderView.module.css';

export interface AssignmentGraderViewProps {
  rolePrefix: GraderRolePrefix;
  courseId: number;
  assignmentId: number;
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  steps: StepResponseDto[];
  loading: boolean;
  submissionItems: StepSubmissionItem[];
  studentMap: Map<number, StudentInfo>;
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveSuccessIds: Set<number>;
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  filterTab: GraderFilterTab;
  onFilterTabChange: (tab: GraderFilterTab) => void;
  sortBy: NeedsGradingSortOption;
  onSortByChange: (sort: NeedsGradingSortOption) => void;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  gradingRunsHref?: string;
}

export function AssignmentGraderView({
  rolePrefix,
  courseId,
  assignmentId,
  course,
  assignment,
  steps,
  loading,
  submissionItems,
  studentMap,
  gradeDrafts,
  savingSubIds,
  saveSuccessIds,
  gradingTimelines,
  gradingClockOffsetMs,
  regradingSubIds,
  regradeErrors,
  filterTab,
  onFilterTabChange,
  sortBy,
  onSortByChange,
  onDraftChange,
  onSaveGrade,
  onRegrade,
  gradingRunsHref,
}: AssignmentGraderViewProps) {
  // Counts
  const gradedItems = useMemo(
    () => submissionItems.filter((i) => isSubmissionGraded(i.latestSubmission)),
    [submissionItems]
  );
  const needsGradingItems = useMemo(
    () => submissionItems.filter((i) => !isSubmissionGraded(i.latestSubmission)),
    [submissionItems]
  );

  const gradedCount = gradedItems.length;
  const needsGradingCount = needsGradingItems.length;

  // Active items for current tab
  const activeItems = filterTab === 'needs-grading' ? needsGradingItems : gradedItems;

  // Sort: When tab is 'needs-grading' and sortBy === 'recent'
  const recentSortedItems = useMemo(() => {
    return [...activeItems].sort((a, b) => {
      const timeA = new Date(a.latestSubmission.createdAt).getTime();
      const timeB = new Date(b.latestSubmission.createdAt).getTime();
      return timeB - timeA || b.latestSubmission.id - a.latestSubmission.id;
    });
  }, [activeItems]);

  // Group by step: Used for 'graded' tab and 'needs-grading' when sortBy === 'step'
  const stepGroupedItems = useMemo(() => {
    // Map of stepId -> items
    const map = new Map<number, StepSubmissionItem[]>();
    activeItems.forEach((item) => {
      const list = map.get(item.stepId) || [];
      list.push(item);
      map.set(item.stepId, list);
    });

    // Sort step groups by step.order ascending
    const sortedSteps = [...steps].sort((a, b) => a.order - b.order);

    return sortedSteps
      .filter((st) => map.has(st.id) && map.get(st.id)!.length > 0)
      .map((st) => ({
        step: st,
        items: map.get(st.id)!,
      }));
  }, [activeItems, steps]);

  const assignmentTitle = assignment?.title || 'Assignment';

  return (
    <div className={styles.container}>
      {/* Title matching Grade Overview layout: Grader with assignment title below */}
      <div className={styles.titleWrapper}>
        <h1 className={styles.title}>Grader</h1>
        {assignmentTitle && (
          <p className={styles.subtitle}>{assignmentTitle}</p>
        )}
      </div>

      {/* Toolbar: Filter Tabs + Sorting Option */}
      <div className={styles.toolbar}>
        <div className={styles.filterTabs}>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              filterTab === 'needs-grading' ? styles.tabBtnActive : ''
            }`}
            onClick={() => onFilterTabChange('needs-grading')}
          >
            Needs Grading ({needsGradingCount})
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              filterTab === 'graded' ? styles.tabBtnActive : ''
            }`}
            onClick={() => onFilterTabChange('graded')}
          >
            Graded ({gradedCount})
          </button>
        </div>

        <div className={styles.toolbarRight}>
          {/* Sorting options (Needs Grading tab only) */}
          {filterTab === 'needs-grading' && needsGradingCount > 0 && (
            <div className={styles.sortContainer}>
              <span className={styles.sortLabel}>Sort by:</span>
              <div className={styles.sortButtonGroup}>
                <button
                  type="button"
                  className={`${styles.sortBtn} ${
                    sortBy === 'recent' ? styles.sortBtnActive : ''
                  }`}
                  onClick={() => onSortByChange('recent')}
                  title="Sort by most recently submitted"
                >
                  Most recent
                </button>
                <button
                  type="button"
                  className={`${styles.sortBtn} ${
                    sortBy === 'step' ? styles.sortBtnActive : ''
                  }`}
                  onClick={() => onSortByChange('step')}
                  title="Sort by steps"
                >
                  By steps
                </button>
              </div>
            </div>
          )}

          {gradingRunsHref && (
            <Link href={gradingRunsHref} className={styles.gradingRunsLink}>
              Grading runs
            </Link>
          )}
        </div>
      </div>

      {/* Submissions Section */}
      {loading ? (
        <div className={styles.loadingState}>Loading assignment submissions...</div>
      ) : activeItems.length === 0 ? (
        <div className={styles.emptyState}>
          No submissions found in &apos;
          {filterTab === 'needs-grading' ? 'Needs Grading' : 'Graded'}
          &apos; category.
        </div>
      ) : filterTab === 'needs-grading' && sortBy === 'recent' ? (
        /* Flat chronological list */
        <div className={styles.submissionsList}>
          {recentSortedItems.map((item) => (
            <AssignmentGraderSubmissionCard
              key={item.id}
              item={item}
              studentMap={studentMap}
              courseTeacherId={course?.teacher_id}
              draft={
                gradeDrafts[item.latestSubmission.id] || {
                  grade: isSubmissionGraded(item.latestSubmission) ? String(item.latestSubmission.grade) : '',
                  feedback: item.latestSubmission.feedbackHtml || '',
                }
              }
              isSaving={savingSubIds.has(item.latestSubmission.id)}
              isSaved={saveSuccessIds.has(item.latestSubmission.id)}
              timeline={gradingTimelines[item.latestSubmission.id]}
              clockOffsetMs={gradingClockOffsetMs}
              isRegrading={regradingSubIds.has(item.latestSubmission.id)}
              regradeError={regradeErrors[item.latestSubmission.id]}
              onDraftChange={onDraftChange}
              onSaveGrade={onSaveGrade}
              onRegrade={onRegrade}
            />
          ))}
        </div>
      ) : (
        /* Grouped by Step with dividers (Graded tab or Needs Grading sorted by steps) */
        <div className={styles.submissionsList}>
          {stepGroupedItems.map((group) => (
            <div key={group.step.id} className={styles.stepGroupContainer}>
              <StepDivider step={group.step} count={group.items.length} />
              <div className={styles.stepGroupItems}>
                {group.items.map((item) => (
                  <AssignmentGraderSubmissionCard
                    key={item.id}
                    item={item}
                    studentMap={studentMap}
                    courseTeacherId={course?.teacher_id}
                    draft={
                      gradeDrafts[item.latestSubmission.id] || {
                        grade: isSubmissionGraded(item.latestSubmission) ? String(item.latestSubmission.grade) : '',
                        feedback: item.latestSubmission.feedbackHtml || '',
                      }
                    }
                    isSaving={savingSubIds.has(item.latestSubmission.id)}
                    isSaved={saveSuccessIds.has(item.latestSubmission.id)}
                    timeline={gradingTimelines[item.latestSubmission.id]}
                    clockOffsetMs={gradingClockOffsetMs}
                    isRegrading={regradingSubIds.has(item.latestSubmission.id)}
                    regradeError={regradeErrors[item.latestSubmission.id]}
                    onDraftChange={onDraftChange}
                    onSaveGrade={onSaveGrade}
                    onRegrade={onRegrade}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
