'use client';

import { useParams } from 'next/navigation';
import { useAssignmentGrader } from '@/lib/hooks/useAssignmentGrader';
import { AssignmentGraderView } from '@/app/components/assignment-grader';

export default function TeacherAssignmentGraderPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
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
    setFilterTab,
    sortBy,
    setSortBy,
    handleDraftChange,
    handleSaveGrade,
    handleRegrade,
  } = useAssignmentGrader(courseId, assignmentId);

  const hasAutogradedSteps = steps.some(
    (s) => s.gradingType?.type === 'AUTOGRADE'
  );

  return (
    <AssignmentGraderView
      rolePrefix="teacher"
      courseId={courseId}
      assignmentId={assignmentId}
      course={course}
      assignment={assignment}
      steps={steps}
      loading={loading}
      submissionItems={submissionItems}
      studentMap={studentMap}
      gradeDrafts={gradeDrafts}
      savingSubIds={savingSubIds}
      saveSuccessIds={saveSuccessIds}
      gradingTimelines={gradingTimelines}
      gradingClockOffsetMs={gradingClockOffsetMs}
      regradingSubIds={regradingSubIds}
      regradeErrors={regradeErrors}
      filterTab={filterTab}
      onFilterTabChange={setFilterTab}
      sortBy={sortBy}
      onSortByChange={setSortBy}
      onDraftChange={handleDraftChange}
      onSaveGrade={handleSaveGrade}
      onRegrade={handleRegrade}
      gradingRunsHref={
        hasAutogradedSteps
          ? `/teacher/courses/${courseId}/assignments/${assignmentId}/grading-runs`
          : undefined
      }
    />
  );
}
