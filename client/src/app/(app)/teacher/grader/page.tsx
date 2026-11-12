'use client';

import { GraderWorkspace } from '@/app/components/assignment-grader';
import { useAllCoursesGrader } from '@/lib/hooks/useAllCoursesGrader';

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Every course's submissions in one grader, reached from the dashboard. */
export default function AllCoursesGraderPage() {
  const grader = useAllCoursesGrader();
  const hasAutogradedSteps = grader.steps.some((step) => step.gradingType?.type === 'AUTOGRADE');

  return (
    <GraderWorkspace
      courseLabel="All courses"
      courseTitle=""
      meta={
        grader.loading
          ? ''
          : `${plural(grader.assignments.length, 'assignment')} across ${plural(grader.courses.length, 'course')}`
      }
      steps={grader.steps}
      assignments={grader.assignments}
      loading={grader.loading}
      submissionItems={grader.submissionItems}
      studentMap={grader.studentMap}
      gradeDrafts={grader.gradeDrafts}
      savingSubIds={grader.savingSubIds}
      saveSuccessIds={grader.saveSuccessIds}
      saveErrors={grader.saveErrors}
      gradingTimelines={grader.gradingTimelines}
      gradingClockOffsetMs={grader.gradingClockOffsetMs}
      regradingSubIds={grader.regradingSubIds}
      regradeErrors={grader.regradeErrors}
      filterTab={grader.filterTab}
      onFilterTabChange={grader.setFilterTab}
      sortBy={grader.sortBy}
      onSortByChange={grader.setSortBy}
      onDraftChange={grader.handleDraftChange}
      onSaveGrade={grader.handleSaveGrade}
      onRegrade={grader.handleRegrade}
      gradingRunsHref={hasAutogradedSteps ? '/teacher/grading-runs' : undefined}
    />
  );
}
