'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { AssignmentGraderSubmissionCard } from '@/app/components/assignment-grader/AssignmentGraderSubmissionCard';
import { isSubmissionGraded } from '@/app/components/assignment-grader/types';
import type {
  CourseGraderViewProps,
  CourseAssignmentGroup,
  CourseStepGroup,
} from './types';
import styles from './CourseGraderView.module.css';

export function CourseGraderView({
  courseId,
  course,
  assignments,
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
}: CourseGraderViewProps) {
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

  // 1. Sort by recent (flat chronological list)
  const recentSortedItems = useMemo(() => {
    return [...activeItems].sort((a, b) => {
      const timeA = new Date(a.latestSubmission.createdAt).getTime();
      const timeB = new Date(b.latestSubmission.createdAt).getTime();
      return timeB - timeA || b.latestSubmission.id - a.latestSubmission.id;
    });
  }, [activeItems]);

  // 2. Group by assignment
  const assignmentGroups = useMemo<CourseAssignmentGroup[]>(() => {
    const map = new Map<number, CourseAssignmentGroup>();

    activeItems.forEach((item) => {
      const aId = item.assignmentId ?? 0;
      const existing = map.get(aId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(aId, {
          assignmentId: aId,
          assignmentTitle: item.assignmentTitle || 'Assignment',
          items: [item],
        });
      }
    });

    // Order by assignments list order if available
    const assignmentOrderMap = new Map<number, number>();
    assignments.forEach((a, index) => assignmentOrderMap.set(a.id, index));

    return Array.from(map.values()).sort((a, b) => {
      const orderA = assignmentOrderMap.get(a.assignmentId) ?? 9999;
      const orderB = assignmentOrderMap.get(b.assignmentId) ?? 9999;
      return orderA - orderB || a.assignmentTitle.localeCompare(b.assignmentTitle);
    });
  }, [activeItems, assignments]);

  // 3. Group by step
  const stepGroups = useMemo<CourseStepGroup[]>(() => {
    const map = new Map<number, CourseStepGroup>();

    activeItems.forEach((item) => {
      const sId = item.stepId;
      const existing = map.get(sId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(sId, {
          stepId: sId,
          step: item.step,
          assignmentId: item.assignmentId ?? 0,
          assignmentTitle: item.assignmentTitle || 'Assignment',
          items: [item],
        });
      }
    });

    // Sort step groups by assignment order, then step order
    const assignmentOrderMap = new Map<number, number>();
    assignments.forEach((a, index) => assignmentOrderMap.set(a.id, index));

    return Array.from(map.values()).sort((a, b) => {
      const assignOrderA = assignmentOrderMap.get(a.assignmentId) ?? 9999;
      const assignOrderB = assignmentOrderMap.get(b.assignmentId) ?? 9999;
      if (assignOrderA !== assignOrderB) return assignOrderA - assignOrderB;
      return a.step.order - b.step.order;
    });
  }, [activeItems, assignments]);

  const courseTitle = course?.title || 'Course';

  return (
    <div className={styles.container}>
      {/* Title section */}
      <div className={styles.titleWrapper}>
        <h1 className={styles.title}>Grader</h1>
        <p className={styles.subtitle}>{courseTitle}</p>
      </div>

      {/* Toolbar: Filter Tabs + Sorting Options */}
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
          {/* Sorting options (Needs Grading tab) */}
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
                    sortBy === 'assignment' ? styles.sortBtnActive : ''
                  }`}
                  onClick={() => onSortByChange('assignment')}
                  title="Group by assignment"
                >
                  By assignment
                </button>
                <button
                  type="button"
                  className={`${styles.sortBtn} ${
                    sortBy === 'step' ? styles.sortBtnActive : ''
                  }`}
                  onClick={() => onSortByChange('step')}
                  title="Group by steps"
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

      {/* Submissions List */}
      {loading ? (
        <div className={styles.loadingState}>Loading submissions...</div>
      ) : activeItems.length === 0 ? (
        <div className={styles.emptyState}>
          No submissions found in &apos;
          {filterTab === 'needs-grading' ? 'Needs Grading' : 'Graded'}
          &apos; category for this course.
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
                  grade: isSubmissionGraded(item.latestSubmission)
                    ? String(item.latestSubmission.grade)
                    : '',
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
      ) : sortBy === 'assignment' ? (
        /* Grouped by Assignment */
        <div className={styles.submissionsList}>
          {assignmentGroups.map((group) => (
            <div key={group.assignmentId} className={styles.groupContainer}>
              <div className={styles.groupDivider}>
                <span className={styles.dividerTitle}>{group.assignmentTitle}</span>
                <span className={styles.dividerCount}>({group.items.length})</span>
              </div>
              <div className={styles.groupItems}>
                {group.items.map((item) => (
                  <AssignmentGraderSubmissionCard
                    key={item.id}
                    item={item}
                    studentMap={studentMap}
                    courseTeacherId={course?.teacher_id}
                    draft={
                      gradeDrafts[item.latestSubmission.id] || {
                        grade: isSubmissionGraded(item.latestSubmission)
                          ? String(item.latestSubmission.grade)
                          : '',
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
      ) : (
        /* Grouped by Step */
        <div className={styles.submissionsList}>
          {stepGroups.map((group) => (
            <div key={group.stepId} className={styles.groupContainer}>
              <div className={styles.groupDivider}>
                <span className={styles.dividerTitle}>{group.assignmentTitle}</span>
                <span className={styles.dividerDot}>•</span>
                <span className={styles.dividerStep}>
                  Step {group.step.order}: {(group.step as { title?: string }).title || `Step ${group.step.order}`}
                </span>
                <span className={styles.dividerCount}>({group.items.length})</span>
              </div>
              <div className={styles.groupItems}>
                {group.items.map((item) => (
                  <AssignmentGraderSubmissionCard
                    key={item.id}
                    item={item}
                    studentMap={studentMap}
                    courseTeacherId={course?.teacher_id}
                    draft={
                      gradeDrafts[item.latestSubmission.id] || {
                        grade: isSubmissionGraded(item.latestSubmission)
                          ? String(item.latestSubmission.grade)
                          : '',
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
