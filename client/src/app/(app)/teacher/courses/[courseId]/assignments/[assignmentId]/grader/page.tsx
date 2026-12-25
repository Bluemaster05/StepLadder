'use client';

import { useParams } from 'next/navigation';
import { useAssignmentGrader } from '@/lib/hooks/useAssignmentGrader';
import { useStudentCards } from '@/lib/hooks/useStudentCards';
import { teacherGraderSimilarity } from '@/app/(app)/_similarity/GraderSimilarityContainer';
import { AssignmentGraderView } from '@/app/components/assignment-grader';

export default function TeacherAssignmentGraderPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const { course, assignment, steps, queue } = useAssignmentGrader(courseId, assignmentId);
  const studentCards = useStudentCards('teacher');
  const hasAutogradedSteps = steps.some((step) => step.gradingType?.type === 'AUTOGRADE');

  return (
    <AssignmentGraderView
      course={course}
      assignment={assignment}
      steps={steps}
      queue={queue}
      studentCards={studentCards}
      similarity={teacherGraderSimilarity}
      courseGraderHref={`/courses/${courseId}/grader`}
      gradingRunsHref={
        hasAutogradedSteps
          ? `/teacher/courses/${courseId}/assignments/${assignmentId}/grading-runs`
          : undefined
      }
    />
  );
}
