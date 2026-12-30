'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useAssignmentGradingCounts } from '@/lib/hooks/useAssignmentGradingCounts';
import { useSimilarityOpenCount } from '@/lib/hooks/useSimilarityOpenCount';
import { useAssignmentOverview } from '@/lib/hooks/useAssignmentOverview';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { TaAssignmentView } from '@/app/components/assignment';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

function TaAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const { assignment, steps, setSteps, loading, loadError, reload, expandedStepIds, toggleStep } =
    useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps);
  const gradingCounts = useAssignmentGradingCounts(assignmentId);
  const similarityOpenCount = useSimilarityOpenCount(assignmentId);
  const overview = useAssignmentOverview(assignmentId, gradingCounts);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);

  return (
    <>
      <TaAssignmentView
        assignment={assignment}
        steps={steps}
        loading={loading}
        loadError={loadError}
        onRetry={() => void reload()}
        expandedStepIds={expandedStepIds}
        onToggleStep={(step) => toggleStep(step, true)}
        submission={submission}
        today={today}
        attachments={attachments.state}
        stepAttachments={attachments.forPlace}
        overview={overview}
        graderHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
        needsGradingCount={gradingCounts?.needsGrading}
        gradingRunsHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
        liveGradingHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/live-grading` : undefined}
        progressOverviewHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
        similarityHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/similarity` : undefined}
        similarityOpenCount={similarityOpenCount}
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}

export default function TaAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <TaAssignmentPageContent />
    </Suspense>
  );
}
