'use client';

import { useParams } from 'next/navigation';
import { GradingRunDetailView } from '@/app/components/grading-runs';
import { useGradingRunDetail } from '@/lib/hooks/useGradingRunDetail';

export default function TeacherGradingRunPage() {
  const params = useParams();
  const runId = Number(params?.runId);
  const detail = useGradingRunDetail(runId, 'teacher');

  return (
    <GradingRunDetailView
      run={detail.run}
      loading={detail.loading}
      error={detail.error}
      backLinks={detail.backLinks}
      runHref={detail.runHref}
      submissionHref={detail.submissionHref}
      gradingPageHref={detail.gradingPageHref}
      onRerun={detail.onRerun}
      isRerunning={detail.isRerunning}
      rerunError={detail.rerunError}
      submissionFileUrl={detail.submissionFileUrl}
      graderFileUrl={detail.graderFileUrl}
      activityFileUrl={detail.activityFileUrl}
      canOpenConfig={true}
    />
  );
}
