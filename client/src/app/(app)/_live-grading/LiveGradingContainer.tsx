'use client';

import { useParams } from 'next/navigation';
import { LiveGradingView } from '@/app/components/grading-runs';
import { useLiveGrading } from '@/lib/hooks/useLiveGrading';
import { useStudentCards } from '@/lib/hooks/useStudentCards';

/** The live grading page, the same for teachers and TAs. */
export function LiveGradingContainer({ role }: { role: 'teacher' | 'ta' }) {
  const params = useParams();
  const courseId = Number(params.courseId);
  const assignmentId = Number(params.assignmentId);
  const live = useLiveGrading(courseId, assignmentId);
  const studentCards = useStudentCards(role);

  return (
    <LiveGradingView
      {...live}
      courseId={courseId}
      assignmentHref={`/${role}/courses/${courseId}/assignments/${assignmentId}`}
      runHref={(runId) => `/${role}/grading-runs/${runId}`}
      studentCards={studentCards}
    />
  );
}
