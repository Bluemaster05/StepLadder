'use client';

import { QueueSkeleton, SubmissionSkeleton } from './GraderSkeletons';
import { LoadingText } from '@/app/components/skeleton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppLink } from '@/app/components/app-link';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import { scrollToStart } from '@/app/components/pager';
import { SearchableSelect } from '@/app/components/searchable-select';
import type { StudentCards } from '@/app/components/student-card';
import { DisabledReason, InfoTip, TIPS, TipText } from '@/app/components/tooltip';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GraderSubmissionDetail } from './GraderSubmissionDetail';
import {
  buildQueueGroups,
  formatShortDate,
  formatSubmittedAgo,
  graderItemStatus,
  initialsFor,
  rowStep,
  stepLabel,
} from './graderDisplay';
import type { GradeDraft, GraderFilterOption, GraderQueue, GraderSortOption } from './types';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './GraderWorkspace.module.css';

export interface GraderWorkspaceProps {
  courseLabel: string;
  courseTitle: string;
  meta: string;
  archived?: boolean;
  queue: GraderQueue;
  /** Graders covering several assignments pass these; they add the assignment filter and sort */
  assignments?: GraderFilterOption[];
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
  /** Similarity flags on the open work, shown under the student's name */
  similarity?: (item: GraderQueueItemDto, readOnly: boolean) => ReactNode;
  onBrowseFiles?: BrowseSubmissionFiles;
}

const EMPTY_DRAFT: GradeDraft = { grade: '', feedback: '' };

const SORT_LABELS: Record<GraderSortOption, string> = {
  recent: 'Most recent',
  waiting: 'Longest wait',
  assignment: 'By assignment',
  step: 'By step',
};

/** The two-pane grader: a list of students' work on the left, the open one on the right. */
export function GraderWorkspace({
  courseLabel,
  courseTitle,
  meta,
  archived = false,
  queue,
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
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const { filterTab, rows, totals, loading, selected, selectedIndex } = queue;
  // Searching keeps the totals from before until the new ones arrive
  const areTotalsLoading = loading && totals.needsGrading === 0 && totals.graded === 0;
  // The options' titles name the course too when the grader covers several courses
  const titles = assignments && new Map(assignments.map(({ id, title }) => [id, title]));
  const assignmentOf = titles
    ? (item: GraderQueueItemDto) => titles.get(item.assignmentId) ?? item.assignmentTitle
    : null;
  const groups = buildQueueGroups(rows, queue.sortBy, assignmentOf);
  const hasFilters =
    queue.search.trim() !== '' || queue.stepFilter !== null || queue.assignmentFilter !== null;
  const total = filterTab === 'graded' ? totals.graded : totals.needsGrading;
  const sortOptions: GraderSortOption[] = ['recent', 'waiting'];
  if (assignments) sortOptions.push('assignment');
  if (!isSingleStep) sortOptions.push('step');
  // Step numbers repeat across assignments, so steps are offered once one assignment is chosen
  const needsAssignmentFirst = Boolean(assignments) && queue.assignmentFilter === null;

  const showDetail = () => {
    setIsDetailOpen(true);
    // On narrow screens the submission replaces the list, so start at its top
    if (window.matchMedia('(max-width: 900px)').matches) scrollToStart(workspaceRef.current);
  };

  // Once a grade is in, the next student's work takes its place. On narrow screens, go back up
  // so the change of student shows, and keep keyboard focus with the work
  const justGradedName = queue.justGradedName;
  const selectedId = selected?.solutionId ?? null;
  useEffect(() => {
    if (!justGradedName) return;
    if (window.matchMedia('(max-width: 900px)').matches) scrollToStart(workspaceRef.current);
    if (document.activeElement === document.body) detailRef.current?.focus({ preventScroll: true });
  }, [justGradedName, selectedId]);

  const selectRow = (index: number) => {
    queue.onSelect(index);
    showDetail();
  };

  const emptyMessage = hasFilters
    ? 'No submissions match your filters.'
    : filterTab === 'needs-grading'
      ? queue.live
        ? 'Nothing waiting. New submissions will appear automatically.'
        : 'Nothing needs grading.'
      : 'No graded submissions yet.';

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

        {archived && (
          <p className={assignmentStyles.archivedNotice} role="status">
            This course is archived and read-only. Grading is disabled.
          </p>
        )}

        <div ref={workspaceRef}>
          {queue.justGradedName && (
            <p className={styles.savedNotice} role="status">
              Grade submitted for {queue.justGradedName}.
            </p>
          )}

          <div className={`${styles.workspace} ${isDetailOpen ? styles.detailOpen : ''}`}>
            <section className={styles.queue} aria-label="Submissions">
              <div className={styles.queueControls}>
                <div className={styles.tabsRow}>
                  <div className={styles.tabs}>
                    <button
                      type="button"
                      className={`${styles.tab} ${filterTab === 'needs-grading' ? styles.tabActive : ''}`}
                      aria-pressed={filterTab === 'needs-grading'}
                      onClick={() => queue.onFilterTabChange('needs-grading')}
                    >
                      Needs grading (<LoadingText loading={areTotalsLoading} width="2ch">{totals.needsGrading}</LoadingText>)
                    </button>
                    <button
                      type="button"
                      className={`${styles.tab} ${filterTab === 'graded' ? styles.tabActive : ''}`}
                      aria-pressed={filterTab === 'graded'}
                      onClick={() => queue.onFilterTabChange('graded')}
                    >
                      Graded (<LoadingText loading={areTotalsLoading} width="2ch">{totals.graded}</LoadingText>)
                    </button>
                  </div>
                  <InfoTip label="Needs grading">{TIPS.needsGrading}</InfoTip>
                </div>

                {hasManualSteps && !archived && (
                  <div className={styles.liveRow}>
                    <label className={styles.liveToggle}>
                      <input
                        type="checkbox"
                        checked={queue.live}
                        onChange={(e) => queue.onLiveChange(e.target.checked)}
                      />
                      Live manual grading
                      {queue.live && <span className={styles.liveDot} aria-hidden="true" />}
                    </label>
                    <InfoTip label="Live manual grading">{TIPS.liveGrading}</InfoTip>
                  </div>
                )}

                <input
                  type="search"
                  className={styles.control}
                  placeholder="Search by name or email"
                  aria-label="Search submissions"
                  value={queue.search}
                  onChange={(e) => queue.onSearchChange(e.target.value)}
                />

                {assignments && (
                  <SearchableSelect
                    inputClassName={styles.control}
                    ariaLabel="Filter by assignment"
                    placeholder="Search assignments"
                    value={String(queue.assignmentFilter ?? 'all')}
                    allOption={{ value: 'all', label: 'All assignments' }}
                    options={assignments.map((assignment) => ({
                      value: String(assignment.id),
                      label: assignment.title,
                    }))}
                    emptyText="No assignments match"
                    onChange={(next) => queue.onAssignmentFilterChange(next === 'all' ? null : Number(next))}
                  />
                )}

                <div className={styles.controlRow}>
                  {!isSingleStep && (
                    <DisabledReason reason={needsAssignmentFirst ? TIPS.chooseAssignmentFirst : null} block>
                      <select
                        className={styles.control}
                        aria-label="Filter by step"
                        value={queue.stepFilter ?? 'all'}
                        disabled={needsAssignmentFirst}
                        onChange={(e) =>
                          queue.onStepFilterChange(e.target.value === 'all' ? null : Number(e.target.value))
                        }
                      >
                        <option value="all">All steps</option>
                        {queue.stepOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.title}
                          </option>
                        ))}
                      </select>
                    </DisabledReason>
                  )}
                  <select
                    className={styles.control}
                    aria-label="Sort submissions"
                    value={queue.sortBy}
                    onChange={(e) => {
                      const next = sortOptions.find((option) => option === e.target.value);
                      if (next) queue.onSortByChange(next);
                    }}
                  >
                    {sortOptions.map((option) => (
                      <option key={option} value={option}>
                        {SORT_LABELS[option]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={styles.queueList}>
                {loading ? (
                  <QueueSkeleton />
                ) : queue.error ? (
                  <div className={styles.queueEmpty} role="alert">
                    <p>{queue.error}</p>
                    <button type="button" className={styles.linkButton} onClick={queue.onRetry}>
                      Try again
                    </button>
                  </div>
                ) : rows.length === 0 && !queue.hasMore ? (
                  <p className={styles.queueEmpty}>{emptyMessage}</p>
                ) : (
                  groups.map((group) => (
                    <div key={group.key}>
                      {group.label && <p className={styles.groupLabel}>{group.label}</p>}
                      {group.items.map((item, position) => {
                        const index = group.start + position;
                        return (
                          <button
                            key={item.solutionId}
                            type="button"
                            className={`${styles.row} ${index === selectedIndex ? styles.rowActive : ''}`}
                            aria-current={index === selectedIndex ? 'true' : undefined}
                            onClick={() => selectRow(index)}
                          >
                            <span className={styles.avatar} aria-hidden="true">
                              {initialsFor(item.studentName)}
                            </span>
                            <span className={styles.rowText}>
                              <span className={styles.rowName}>
                                {item.studentName}
                                {item.isStaffSubmission && (
                                  <TipText tip={TIPS.staffSubmission} className={styles.staffTag} focusable={false}>
                                    staff
                                  </TipText>
                                )}
                              </span>
                              <span
                                className={styles.rowStep}
                                title={`${assignmentOf ? `${assignmentOf(item)} · ` : ''}${stepLabel(rowStep(item))}`}
                              >
                                {assignmentOf ? `${assignmentOf(item)} · ` : ''}
                                {stepLabel(rowStep(item))}
                              </span>
                              <span className={styles.rowMeta}>
                                <StepStatusPill
                                  status={graderItemStatus(item, queue.gradingTimelines[item.latest.id])}
                                />
                                <span>
                                  {item.attemptCount} {item.attemptCount === 1 ? 'attempt' : 'attempts'} ·{' '}
                                  {queue.liveUpdatedAt === null
                                    ? formatShortDate(item.latest.createdAt)
                                    : formatSubmittedAgo(item.latest.createdAt, queue.liveUpdatedAt)}
                                </span>
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
                {!loading && queue.hasMore && (
                  <button
                    type="button"
                    className={styles.loadMore}
                    onClick={queue.onLoadMore}
                    disabled={queue.loadingMore}
                  >
                    {queue.loadingMore ? 'Loading...' : `Load more (${rows.length} of ${total})`}
                  </button>
                )}
              </div>
            </section>

            <div ref={detailRef} className={styles.detailPane} tabIndex={-1}>
              {selected ? (
                <GraderSubmissionDetail
                  key={selected.solutionId}
                  item={selected}
                  readOnly={archived}
                  studentCards={studentCards}
                  similarity={similarity?.(selected, archived)}
                  detail={queue.detail}
                  error={queue.detailError}
                  assignmentTitle={assignmentOf?.(selected) ?? null}
                  position={selectedIndex + 1}
                  total={total}
                  hasNext={selectedIndex + 1 < rows.length}
                  draft={queue.gradeDrafts[selected.latest.id] ?? EMPTY_DRAFT}
                  isSaving={queue.savingSubIds.has(selected.latest.id)}
                  saveError={queue.saveErrors[selected.latest.id]}
                  gradingTimelines={queue.gradingTimelines}
                  clockOffsetMs={queue.gradingClockOffsetMs}
                  isRegrading={queue.regradingSubIds.has(selected.latest.id)}
                  regradeError={queue.regradeErrors[selected.latest.id]}
                  onBrowseFiles={onBrowseFiles}
                  onDraftChange={queue.onDraftChange}
                  onSaveGrade={queue.onSaveGrade}
                  onRegrade={queue.onRegrade}
                  onOverrideGrade={queue.onOverrideGrade}
                  onOverrideAttempts={queue.onOverrideAttempts}
                  onPrevious={() => selectRow(selectedIndex - 1)}
                  onNext={() => selectRow(selectedIndex + 1)}
                  onBackToQueue={() => setIsDetailOpen(false)}
                  onOpenStep={(item) => {
                    queue.onOpenStep(item);
                    showDetail();
                  }}
                />
              ) : loading ? (
                <SubmissionSkeleton />
              ) : (
                <p className={styles.detailEmpty}>{emptyMessage}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
