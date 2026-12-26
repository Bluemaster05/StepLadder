'use client';

import { SimilarityGroupSkeletons } from './SimilaritySkeletons';
import { LoadingText, useRevealClass } from '@/app/components/skeleton';
import type { ReactNode } from 'react';
import { AppLink } from '@/app/components/app-link';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { assignmentCourseLabels } from '@/app/components/assignment/types';
import { stepLabel } from '@/app/components/assignment-grader/graderDisplay';
import { LoadError } from '@/app/components/load-error';
import { Pager } from '@/app/components/pager';
import { SearchableSelect } from '@/app/components/searchable-select';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { SimilaritySummaryDto } from '@/lib/api/similarity.api';
import { SimilarityGroupCard } from './SimilarityGroupCard';
import { SimilarityStepsPanel } from './SimilarityStepsPanel';
import {
  groupId,
  type SimilarityFilters,
  type SimilarityFlagSource,
  type SimilarityFlagStatus,
  type SimilarityGroupDto,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './Similarity.module.css';

const STATUS_TABS: { id: SimilarityFlagStatus; label: string; empty: string }[] = [
  { id: 'OPEN', label: 'Open', empty: 'No open flags to review.' },
  { id: 'CONFIRMED', label: 'Confirmed', empty: 'No confirmed flags.' },
  { id: 'DISMISSED', label: 'Dismissed', empty: 'No dismissed flags.' },
];

export interface AssignmentSimilarityViewProps {
  assignment: AssignmentResponseDto | null;
  assignmentHref: string;
  /** Where one submission opens for grading */
  graderHref: string;
  summary: SimilaritySummaryDto | null;
  summaryError: string | null;
  filters: SimilarityFilters;
  onFiltersChange: (changes: Partial<SimilarityFilters>) => void;
  groups: SimilarityGroupDto[];
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** The group being saved */
  busyGroupId: string | null;
  onReview: (group: SimilarityGroupDto, status: SimilarityFlagStatus, solutionId?: number) => void;
  onRemoveFlag: (group: SimilarityGroupDto, flagId: number) => void;
  onCompare: (group: SimilarityGroupDto) => void;
  scanningStepIds: number[];
  onCheckNow: (stepId: number) => void;
  compareModal: ReactNode;
}

/** An assignment's similar submissions to review, and how each step's last check went. */
export function AssignmentSimilarityView({
  assignment,
  assignmentHref,
  graderHref,
  summary,
  summaryError,
  filters,
  onFiltersChange,
  groups,
  total,
  page,
  totalPages,
  pageSize,
  onPageChange,
  loading,
  error,
  onRetry,
  busyGroupId,
  onReview,
  onRemoveFlag,
  onCompare,
  scanningStepIds,
  onCheckNow,
  compareModal,
}: AssignmentSimilarityViewProps) {
  const reveal = useRevealClass(loading);
  const { label, title } = assignmentCourseLabels(assignment);
  const isAssignmentLoading = loading && assignment === null;
  const canResolve = summary?.canResolve ?? false;
  const hasFilters = filters.stepId !== null || filters.source !== null || filters.search.trim() !== '';
  const tab = STATUS_TABS.find(({ id }) => id === filters.status) ?? STATUS_TABS[0];

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AppLink href={assignmentHref} className={styles.backLink}>
          <span aria-hidden="true">←</span>{' '}<LoadingText loading={isAssignmentLoading} width="16ch">{assignment?.title ?? 'Assignment'}</LoadingText>
        </AppLink>
        <AssignmentHeader courseLabel={label} courseTitle={title} title="Similarity" isLoading={isAssignmentLoading} hasMeta={false} />

        <div className={styles.controls}>
          <div className={styles.tabs} role="group" aria-label="Status">
            {STATUS_TABS.map(({ id, label: tabLabel }) => (
              <button
                key={id}
                type="button"
                className={`${styles.tab} ${id === filters.status ? styles.tabActive : ''}`}
                aria-pressed={id === filters.status}
                onClick={() => onFiltersChange({ status: id })}
              >
                {tabLabel}
                {id === 'OPEN' && summary && summary.openCount > 0 && (
                  <span className={styles.tabCount}>{summary.openCount}</span>
                )}
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <input
              type="search"
              className={styles.control}
              placeholder="Search students"
              aria-label="Search students"
              value={filters.search}
              onChange={(e) => onFiltersChange({ search: e.target.value })}
            />
            <SearchableSelect
              ariaLabel="Step"
              inputClassName={styles.control}
              value={filters.stepId === null ? '' : String(filters.stepId)}
              allOption={{ value: '', label: 'All steps' }}
              options={(summary?.steps ?? []).map((step) => ({
                value: String(step.stepId),
                label: stepLabel({ order: step.stepOrder, title: step.stepTitle }),
              }))}
              onChange={(value) => onFiltersChange({ stepId: value === '' ? null : Number(value) })}
            />
            <select
              className={styles.control}
              aria-label="Flag source"
              value={filters.source ?? ''}
              onChange={(e) =>
                onFiltersChange({ source: e.target.value === '' ? null : (e.target.value as SimilarityFlagSource) })
              }
            >
              <option value="">All sources</option>
              <option value="AUTO">Automatic</option>
              <option value="MANUAL">Flagged by staff</option>
            </select>
          </div>
        </div>

        {error ? (
          <LoadError message={error} onRetry={onRetry} />
        ) : loading ? (
          <SimilarityGroupSkeletons />
        ) : groups.length === 0 ? (
          <p className={styles.empty}>
            {hasFilters ? 'No flags match your filters.' : tab.empty}
          </p>
        ) : (
          <>
            <ul className={`${styles.groups} ${reveal}`}>
              {groups.map((group) => (
                <SimilarityGroupCard
                  key={groupId(group)}
                  group={group}
                  graderHref={graderHref}
                  canResolve={canResolve}
                  isBusy={busyGroupId === groupId(group)}
                  onReview={(status, solutionId) => onReview(group, status, solutionId)}
                  onRemoveFlag={(flagId) => onRemoveFlag(group, flagId)}
                  onCompare={() => onCompare(group)}
                />
              ))}
            </ul>
            <Pager
              page={page}
              totalPages={totalPages}
              pageSize={pageSize}
              total={total}
              onPageChange={onPageChange}
              label="Similarity pages"
            />
          </>
        )}
      </div>

      <aside className={assignmentStyles.rail}>
        <SimilarityStepsPanel
          steps={summary?.steps ?? null}
          error={summaryError}
          onRetry={onRetry}
          scanningStepIds={scanningStepIds}
          onCheckNow={summary?.isArchived ? undefined : onCheckNow}
        />
      </aside>
      {compareModal}
    </div>
  );
}
