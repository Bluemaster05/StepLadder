'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { StudentAssignmentView } from '@/app/components/assignment';

function StudentAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const { assignment, steps, setSteps, loading, expandedStepIds, toggleStep, reload } =
    useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, setSteps, reload);

  return (
    <StudentAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step)}
      submission={submission}
    />
  );
}

export default function StudentAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <StudentAssignmentPageContent />
    </Suspense>
  );
}
