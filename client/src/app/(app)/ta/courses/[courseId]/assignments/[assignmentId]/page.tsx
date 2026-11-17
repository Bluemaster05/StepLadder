'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useAssignmentSubmissions } from '@/lib/hooks/useAssignmentSubmissions';
import { useAssignmentOverview } from '@/lib/hooks/useAssignmentOverview';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { TaAssignmentView } from '@/app/components/assignment';

function TaAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const { assignment, steps, setSteps, loading, expandedStepIds, toggleStep, reload } =
    useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps, reload);
  const courseId = params?.courseId ? Number(params.courseId) : assignment?.course?.id ?? 0;
  const staffSubmissions = useAssignmentSubmissions(courseId, steps.map((s) => s.id));
  const { needsGradingCount } = staffSubmissions;
  const overview = useAssignmentOverview(
    assignmentId,
    staffSubmissions.submissions,
    staffSubmissions.authorIds
  );
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);

  return (
    <TaAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step, true)}
      submission={submission}
      today={today}
      attachments={attachments.state}
      stepAttachments={attachments.forPlace}
      overview={overview}
      graderHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
      needsGradingCount={needsGradingCount}
      gradingRunsHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
      progressOverviewHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
    />
  );
}

export default function TaAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <TaAssignmentPageContent />
    </Suspense>
  );
}
