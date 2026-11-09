'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useCourseGrader } from '@/lib/hooks/useCourseGrader';
import { CourseGraderView } from '@/app/components/course-grader';

export default function CourseGraderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params?.id ? Number(params.id) : 1;

  const {
    course,
    assignments,
    steps,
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
    setFilterTab,
    sortBy,
    setSortBy,
    handleDraftChange,
    handleSaveGrade,
    handleRegrade,
  } = useCourseGrader(courseId);

  // Authorization check: Only teachers and TAs can access the course grader
  useEffect(() => {
    if (!loading && course) {
      const courseRole = course.role?.toUpperCase();
      if (courseRole === 'STUDENT') {
        router.replace(`/student/courses/${courseId}`);
      }
    }
  }, [loading, course, courseId, router]);

  const hasAutogradedSteps = steps.some(
    (s) => s.gradingType?.type === 'AUTOGRADE'
  );

  const isTa = course?.role?.toUpperCase() === 'TEACHING_ASSISTANT';
  const gradingRunsHref = hasAutogradedSteps
    ? isTa
      ? '/ta/grading-runs'
      : '/teacher/grading-runs'
    : undefined;

  return (
    <CourseGraderView
      course={course}
      assignments={assignments}
      steps={steps}
      loading={loading}
      submissionItems={submissionItems}
      studentMap={studentMap}
      gradeDrafts={gradeDrafts}
      savingSubIds={savingSubIds}
      saveSuccessIds={saveSuccessIds}
      saveErrors={saveErrors}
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
      gradingRunsHref={gradingRunsHref}
    />
  );
}
