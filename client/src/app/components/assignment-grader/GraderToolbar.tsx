'use client';

import { SearchableSelect } from '@/app/components/searchable-select';
import { LoadingText } from '@/app/components/skeleton';
import { InfoTip, TIPS } from '@/app/components/tooltip';
import type { GraderFilterOption, GraderQueue, GraderSortOption, GraderView } from './types';
import styles from './GraderWorkspace.module.css';

const SORT_LABELS: Record<GraderSortOption, string> = {
  waiting: 'Oldest first',
  recent: 'Newest first',
  assignment: 'By assignment',
  step: 'By step',
};

const ALL = 'all';

export interface GraderToolbarProps {
  queue: GraderQueue;
  courses?: GraderFilterOption[];
  assignments?: (GraderFilterOption & { courseId?: number })[];
  isSingleStep: boolean;
  canGoLive: boolean;
}

/** Which list is shown, and what it is narrowed to. */
export function GraderToolbar({ queue, courses, assignments, isSingleStep, canGoLive }: GraderToolbarProps) {
  const { view, filters, submissions } = queue;
  // Searching keeps the totals from before until the new ones arrive
  const areTotalsLoading =
    submissions.loading && submissions.totals.needsGrading === 0 && submissions.totals.graded === 0;

  const courseTitles = new Map(courses?.map(({ id, title }) => [id, title]));
  const assignmentOptions = (assignments ?? [])
    .filter(({ courseId }) => filters.courseFilter === null || courseId === filters.courseFilter)
    .map(({ id, title, courseId }) => {
      // Names repeat across courses
      const course = filters.courseFilter === null && courseId ? courseTitles.get(courseId) : undefined;
      return { value: String(id), label: course ? `${course} · ${title}` : title };
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  const sortOptions: GraderSortOption[] = ['waiting', 'recent'];
  if (assignments) sortOptions.push('assignment');
  if (!isSingleStep) sortOptions.push('step');

  const tab = (value: GraderView, label: string, count?: number) => (
    <button
      type="button"
      className={`${styles.tab} ${view === value ? styles.tabActive : ''}`}
      aria-pressed={view === value}
      onClick={() => queue.onViewChange(value)}
    >
      {label}
      {count !== undefined && (
        <span className={styles.tabCount}>
          <LoadingText loading={areTotalsLoading} width="2ch">
            {count}
          </LoadingText>
        </span>
      )}
    </button>
  );

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarRow}>
        <div className={styles.tabs} role="group" aria-label="Grader view">
          {tab('needs-grading', 'Needs grading', submissions.totals.needsGrading)}
          {tab('students', 'Students')}
          {tab('graded', 'Graded', submissions.totals.graded)}
        </div>
        {canGoLive && view === 'needs-grading' && (
          <div className={styles.liveRow}>
            <label className={styles.liveToggle}>
              <input
                type="checkbox"
                checked={submissions.live}
                onChange={(e) => submissions.onLiveChange(e.target.checked)}
              />
              Live manual grading
              {submissions.live && <span className={styles.liveDot} aria-hidden="true" />}
            </label>
            <InfoTip label="Live manual grading">{TIPS.liveGrading}</InfoTip>
          </div>
        )}
      </div>

      <div className={styles.filters}>
        <input
          type="search"
          className={`${styles.control} ${styles.search}`}
          placeholder="Search by name or email"
          aria-label="Search by name or email"
          value={filters.search}
          onChange={(e) => filters.onSearchChange(e.target.value)}
        />
        {courses && (
          <div className={styles.filter}>
            <SearchableSelect
              inputClassName={styles.control}
              ariaLabel="Filter by course"
              placeholder="Search courses"
              value={String(filters.courseFilter ?? ALL)}
              allOption={{ value: ALL, label: 'All courses' }}
              options={courses.map(({ id, title }) => ({ value: String(id), label: title }))}
              emptyText="No courses match"
              onChange={(next) => filters.onCourseFilterChange(next === ALL ? null : Number(next))}
            />
          </div>
        )}
        {assignments && (
          <div className={styles.filter}>
            <SearchableSelect
              inputClassName={styles.control}
              ariaLabel="Filter by assignment"
              placeholder="Search assignments"
              value={String(filters.assignmentFilter ?? ALL)}
              allOption={{ value: ALL, label: 'All assignments' }}
              options={assignmentOptions}
              emptyText="No assignments match"
              onChange={(next) => filters.onAssignmentFilterChange(next === ALL ? null : Number(next))}
            />
          </div>
        )}
        {/* Step numbers repeat across assignments, so steps are offered once one is chosen */}
        {!isSingleStep && (!assignments || filters.assignmentFilter !== null) && (
          <div className={styles.filter}>
            <SearchableSelect
              inputClassName={styles.control}
              ariaLabel="Filter by step"
              placeholder="Search steps"
              value={String(filters.stepFilter ?? ALL)}
              allOption={{ value: ALL, label: 'All steps' }}
              options={filters.stepOptions.map(({ id, title }) => ({ value: String(id), label: title }))}
              emptyText="No steps match"
              onChange={(next) => filters.onStepFilterChange(next === ALL ? null : Number(next))}
            />
          </div>
        )}
        {view !== 'students' && (
          <select
            className={`${styles.control} ${styles.sort}`}
            aria-label="Sort submissions"
            value={submissions.sortBy}
            onChange={(e) => {
              const next = sortOptions.find((option) => option === e.target.value);
              if (next) submissions.onSortByChange(next);
            }}
          >
            {sortOptions.map((option) => (
              <option key={option} value={option}>
                {SORT_LABELS[option]}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
