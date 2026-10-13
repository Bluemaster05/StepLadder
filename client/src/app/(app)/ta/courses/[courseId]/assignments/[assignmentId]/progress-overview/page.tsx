'use client';

import { useParams } from 'next/navigation';
import { useGradeOverview } from '@/lib/hooks/useGradeOverview';
import { ProgressOverviewView } from '@/app/components/grade-overview';

export default function TaProgressOverviewPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    course,
    assignment,
    students,
    loading,
    totalPossiblePoints,
    expandedStudentIds,
    expandedStepIds,
    onToggleStudent,
    onToggleStep,
  } = useGradeOverview(courseId, assignmentId);

  return (
    <ProgressOverviewView
      rolePrefix="ta"
      courseId={courseId}
      assignmentId={assignmentId}
      assignmentTitle={assignment?.title ?? 'Assignment'}
      courseTitle={course?.title ?? 'Course'}
      totalPossiblePoints={totalPossiblePoints}
      students={students}
      loading={loading}
      expandedStudentIds={expandedStudentIds}
      expandedStepIds={expandedStepIds}
      onToggleStudent={onToggleStudent}
      onToggleStep={onToggleStep}
    />
  );
}
