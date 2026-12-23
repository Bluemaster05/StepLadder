'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import { SearchableSelect } from '@/app/components/searchable-select';
import type { GradingTimeline } from '@/app/components/grading-status';
import { GraderSubmissionDetail } from './GraderSubmissionDetail';
import {
  buildQueueGroups,
  formatShortDate,
  graderItemStatus,
  initialsFor,
  stepLabel,
  type GraderSortOption,
} from './graderDisplay';
import {
  feedbackDraftOf,
  isSubmissionGraded,
  type GradeDraft,
  type GraderFilterTab,
  type StepSubmissionItem,
  type StudentInfo,
} from './types';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './GraderWorkspace.module.css';

export interface GraderWorkspaceProps {
  courseLabel: string;
  courseTitle: string;
  meta: string;
  courseTeacherId?: number | null;
  steps: StepResponseDto[];
  /** Only the course-wide grader passes this. It adds the assignment filter and sort. */
  assignments?: { id: number; title: string }[];
  loading: boolean;
  submissionItems: StepSubmissionItem[];
  studentMap: Map<number, StudentInfo>;
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveSuccessIds: Set<number>;
  saveErrors: Record<number, string>;
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  filterTab: GraderFilterTab;
  onFilterTabChange: (tab: GraderFilterTab) => void;
  sortBy: GraderSortOption;
  onSortByChange: (sort: GraderSortOption) => void;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  gradingRunsHref?: string;
  /** On an assignment's grader: the course-wide grader with every assignment */
  courseGraderHref?: string;
  backLink?: { href: string; label: string };
  /** The page is about one step, so its filter and sort are hidden. */
  isSingleStep?: boolean;
}

const FIRST_ROW = { id: null, index: 0 };

function draftFor(item: StepSubmissionItem, drafts: Record<number, GradeDraft>): GradeDraft {
  const latest = item.latestSubmission;
  return (
    drafts[latest.id] ?? {
      grade: isSubmissionGraded(latest) ? String(latest.grade) : '',
      feedback: feedbackDraftOf(latest),
    }
  );
}

export function GraderWorkspace({
  courseLabel,
  courseTitle,
  meta,
  courseTeacherId,
  steps,
  assignments,
  loading,
  submissionItems,
  studentMap,
  gradeDrafts,
  savingSubIds,
  saveSuccessIds,
  saveErrors,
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
  courseGraderHref,
  backLink,
  isSingleStep = false,
}: GraderWorkspaceProps) {
  const [search, setSearch] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState('all');
  const [stepFilter, setStepFilter] = useState('all');
  const [selection, setSelection] = useState<{ id: string | null; index: number }>(FIRST_ROW);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);

  const isGraded = (item: StepSubmissionItem) => isSubmissionGraded(item.latestSubmission);
  const needsGradingCount = submissionItems.filter((item) => !isGraded(item)).length;
  const gradedCount = submissionItems.length - needsGradingCount;
  const tabItems = submissionItems.filter((item) =>
    filterTab === 'graded' ? isGraded(item) : !isGraded(item)
  );

  const assignmentItems = tabItems.filter(
    (item) => assignmentFilter === 'all' || String(item.assignmentId) === assignmentFilter
  );
  const stepOptions = [
    ...new Map(assignmentItems.map((item) => [item.stepId, item])).values(),
  ].sort((a, b) => (a.assignmentId ?? 0) - (b.assignmentId ?? 0) || a.step.order - b.step.order);

  const query = search.trim().toLowerCase();
  const matchingItems = assignmentItems.filter(
    (item) =>
      (stepFilter === 'all' || String(item.stepId) === stepFilter) &&
      (!query ||
        item.studentName.toLowerCase().includes(query) ||
        item.studentEmail.toLowerCase().includes(query))
  );
  const groups = buildQueueGroups(matchingItems, sortBy, assignments);
  const visibleItems = groups.flatMap((group) => group.items);
  const hasFilters = query !== '' || stepFilter !== 'all' || assignmentFilter !== 'all';

  // When the selected row leaves the list (it was just graded), the row now in its place opens.
  const foundIndex = visibleItems.findIndex((item) => item.id === selection.id);
  if (foundIndex >= 0 && foundIndex !== selection.index) {
    setSelection({ id: selection.id, index: foundIndex });
  }
  const activeIndex =
    foundIndex >= 0 ? foundIndex : Math.min(selection.index, visibleItems.length - 1);
  const selected = visibleItems[activeIndex] ?? null;

  const justGraded = submissionItems.find((item) => saveSuccessIds.has(item.latestSubmission.id));

  const selectRow = (item: StepSubmissionItem, index: number) => {
    setSelection({ id: item.id, index });
    setIsDetailOpen(true);
    if (window.matchMedia('(max-width: 900px)').matches) {
      // Only the content area scrolls; scrollIntoView would also shift the app shell
      detailRef.current?.closest('main')?.scrollTo({ top: 0 });
    }
  };

  const changeTab = (tab: GraderFilterTab) => {
    onFilterTabChange(tab);
    setStepFilter('all');
    setSelection(FIRST_ROW);
  };

  const openItem = (item: StepSubmissionItem) => {
    onFilterTabChange(isGraded(item) ? 'graded' : 'needs-grading');
    setStepFilter('all');
    setSelection({ id: item.id, index: 0 });
  };

  const emptyMessage = hasFilters
    ? 'No submissions match your filters.'
    : filterTab === 'needs-grading'
      ? 'All caught up. Nothing needs grading.'
      : 'No graded submissions yet.';

  const sortOptions: { value: GraderSortOption; label: string }[] = [
    { value: 'recent', label: 'Most recent' },
    ...(assignments ? [{ value: 'assignment' as const, label: 'By assignment' }] : []),
    { value: 'step', label: 'By step' },
  ];

  return (
    <div className={`${assignmentStyles.page} ${pageWidth.full}`}>
      <div className={styles.fullWidth}>
        {backLink && (
          <Link href={backLink.href} className={styles.backLink}>
            <span aria-hidden="true">←</span> {backLink.label}
          </Link>
        )}

        <AssignmentHeader
          courseLabel={courseLabel}
          courseTitle={courseTitle}
          title="Grader"
          meta={meta}
          actions={
            gradingRunsHref || courseGraderHref ? (
              <span className={styles.headerLinks}>
                {courseGraderHref && (
                  <Link href={courseGraderHref} className={styles.headerLink}>
                    All assignments
                  </Link>
                )}
                {gradingRunsHref && (
                  <Link href={gradingRunsHref} className={styles.headerLink}>
                    Grading runs
                  </Link>
                )}
              </span>
            ) : undefined
          }
        />

        {justGraded && (
          <p className={styles.savedNotice} role="status">
            Grade submitted for {justGraded.studentName}.
          </p>
        )}

        <div className={`${styles.workspace} ${isDetailOpen ? styles.detailOpen : ''}`}>
          <section className={styles.queue} aria-label="Submissions">
            <div className={styles.queueControls}>
              <div className={styles.tabs}>
                <button
                  type="button"
                  className={`${styles.tab} ${filterTab === 'needs-grading' ? styles.tabActive : ''}`}
                  aria-pressed={filterTab === 'needs-grading'}
                  onClick={() => changeTab('needs-grading')}
                >
                  Needs grading ({needsGradingCount})
                </button>
                <button
                  type="button"
                  className={`${styles.tab} ${filterTab === 'graded' ? styles.tabActive : ''}`}
                  aria-pressed={filterTab === 'graded'}
                  onClick={() => changeTab('graded')}
                >
                  Graded ({gradedCount})
                </button>
              </div>

              <input
                type="search"
                className={styles.control}
                placeholder="Search by name or email"
                aria-label="Search submissions"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelection(FIRST_ROW);
                }}
              />

              {assignments && (
                <SearchableSelect
                  inputClassName={styles.control}
                  ariaLabel="Filter by assignment"
                  placeholder="Search assignments"
                  value={assignmentFilter}
                  allOption={{ value: 'all', label: 'All assignments' }}
                  options={assignments.map((assignment) => ({
                    value: String(assignment.id),
                    label: assignment.title,
                  }))}
                  emptyText="No assignments match"
                  onChange={(next) => {
                    setAssignmentFilter(next);
                    setStepFilter('all');
                    setSelection(FIRST_ROW);
                  }}
                />
              )}

              {!isSingleStep && (
                <div className={styles.controlRow}>
                  <select
                    className={styles.control}
                    aria-label="Filter by step"
                    value={stepFilter}
                    onChange={(e) => {
                      setStepFilter(e.target.value);
                      setSelection(FIRST_ROW);
                    }}
                  >
                    <option value="all">All steps</option>
                    {stepOptions.map((option) => (
                      <option key={option.stepId} value={option.stepId}>
                        {assignments && option.assignmentTitle ? `${option.assignmentTitle} · ` : ''}
                        {stepLabel(option.step)}
                      </option>
                    ))}
                  </select>
                  <select
                    className={styles.control}
                    aria-label="Sort submissions"
                    value={sortBy}
                    onChange={(e) => {
                      const next = sortOptions.find((option) => option.value === e.target.value);
                      if (next) onSortByChange(next.value);
                      setSelection(FIRST_ROW);
                    }}
                  >
                    {sortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className={styles.queueList}>
              {loading ? (
                <p className={styles.queueEmpty}>Loading submissions...</p>
              ) : visibleItems.length === 0 ? (
                <p className={styles.queueEmpty}>{emptyMessage}</p>
              ) : (
                groups.map((group) => (
                  <div key={group.key}>
                    {group.label && <p className={styles.groupLabel}>{group.label}</p>}
                    {group.items.map((item) => {
                      const index = visibleItems.indexOf(item);
                      const attemptCount = item.allSubmissions.length;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`${styles.row} ${index === activeIndex ? styles.rowActive : ''}`}
                          aria-current={index === activeIndex ? 'true' : undefined}
                          onClick={() => selectRow(item, index)}
                        >
                          <span className={styles.avatar} aria-hidden="true">
                            {initialsFor(item.studentName)}
                          </span>
                          <span className={styles.rowText}>
                            <span className={styles.rowName}>{item.studentName}</span>
                            <span className={styles.rowStep}>
                              {item.assignmentTitle ? `${item.assignmentTitle} · ` : ''}
                              {stepLabel(item.step)}
                            </span>
                            <span className={styles.rowMeta}>
                              <StepStatusPill
                                status={graderItemStatus(
                                  item,
                                  gradingTimelines[item.latestSubmission.id]
                                )}
                              />
                              <span>
                                {attemptCount} {attemptCount === 1 ? 'attempt' : 'attempts'} ·{' '}
                                {formatShortDate(item.latestSubmission.createdAt)}
                              </span>
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </section>

          <div className={styles.detailPane} ref={detailRef}>
            {selected ? (
              <GraderSubmissionDetail
                key={selected.id}
                item={selected}
                submissionItems={submissionItems}
                steps={steps}
                position={activeIndex + 1}
                total={visibleItems.length}
                studentMap={studentMap}
                courseTeacherId={courseTeacherId}
                draft={draftFor(selected, gradeDrafts)}
                isSaving={savingSubIds.has(selected.latestSubmission.id)}
                saveError={saveErrors[selected.latestSubmission.id]}
                gradingTimelines={gradingTimelines}
                clockOffsetMs={gradingClockOffsetMs}
                isRegrading={regradingSubIds.has(selected.latestSubmission.id)}
                regradeError={regradeErrors[selected.latestSubmission.id]}
                onDraftChange={onDraftChange}
                onSaveGrade={onSaveGrade}
                onRegrade={onRegrade}
                onPrevious={() => selectRow(visibleItems[activeIndex - 1], activeIndex - 1)}
                onNext={() => selectRow(visibleItems[activeIndex + 1], activeIndex + 1)}
                onBackToQueue={() => setIsDetailOpen(false)}
                onOpenItem={openItem}
              />
            ) : (
              <p className={styles.detailEmpty}>{loading ? 'Loading...' : emptyMessage}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
