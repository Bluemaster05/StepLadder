'use client';

import { useParams } from 'next/navigation';
import { useGradeOverview } from '@/lib/hooks/useGradeOverview';
import { useToday } from '@/lib/hooks/useToday';
import { ProgressOverviewView } from '@/app/components/grade-overview';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

export default function TeacherProgressOverviewPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const today = useToday();

  const {
    course,
    assignment,
    steps,
    students,
    loading,
    loadError,
    onRetry,
    totalPossiblePoints,
    expandedStudentIds,
    expandedStepIds,
    onToggleStudent,
    onToggleStep,
    onOverrideStepGrade,
    onOverrideAssignmentGrade,
    onOverrideStepAttempts,
    onOverrideAssignmentDueDate,
  } = useGradeOverview(courseId, assignmentId);

  const archived = Boolean(course?.archivedAt ?? assignment?.course?.archivedAt);

  return (
    <>
      <ProgressOverviewView
        rolePrefix="teacher"
        courseId={courseId}
        assignmentId={assignmentId}
        assignment={assignment}
        archived={archived}
        stepCount={steps.length}
        today={today}
        totalPossiblePoints={totalPossiblePoints}
        students={students}
        loading={loading}
        loadError={loadError}
        onRetry={onRetry}
        expandedStudentIds={expandedStudentIds}
        expandedStepIds={expandedStepIds}
        onToggleStudent={onToggleStudent}
        onToggleStep={onToggleStep}
        onOverrideStepGrade={archived ? undefined : onOverrideStepGrade}
        onOverrideAssignmentGrade={archived ? undefined : onOverrideAssignmentGrade}
        onOverrideStepAttempts={archived ? undefined : onOverrideStepAttempts}
        onOverrideAssignmentDueDate={archived ? undefined : onOverrideAssignmentDueDate}
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
