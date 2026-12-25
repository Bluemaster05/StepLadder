'use client';

import { useParams } from 'next/navigation';
import { useStudentGrades } from '@/lib/hooks/useStudentGrades';
import { StudentGradesView, courseGradesLabel } from '@/app/components/student-grades';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

export default function TeacherStudentGradesPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const studentId = params?.studentId ? Number(params.studentId) : 1;
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();

  const {
    course,
    studentName,
    studentEmail,
    assignments,
    loading,
    loadError,
    onRetry,
    expandedAssignmentIds,
    expandedStepIds,
    onToggleAssignment,
    onToggleStep,
    onOverrideStepGrade,
    onOverrideAssignmentGrade,
    onOverrideStepAttempts,
    onOverrideAssignmentDueDate,
  } = useStudentGrades(courseId, studentId);

  const archived = Boolean(course?.archivedAt);

  return (
    <>
      <StudentGradesView
        rolePrefix="teacher"
        courseId={courseId}
        courseTitle={course?.title ?? ''}
        courseLabel={courseGradesLabel(course)}
        archived={archived}
        studentId={studentId}
        studentName={studentName}
        studentEmail={studentEmail}
        assignments={assignments}
        loading={loading}
        loadError={loadError}
        onRetry={onRetry}
        expandedAssignmentIds={expandedAssignmentIds}
        expandedStepIds={expandedStepIds}
        onToggleAssignment={onToggleAssignment}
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
