'use client';

import { useParams } from 'next/navigation';
import { SubmissionDetailView } from '@/app/components/grading-runs';
import { useSubmissionDetail } from '@/lib/hooks/useSubmissionDetail';

export default function TaSubmissionPage() {
  const params = useParams();
  const submissionId = Number(params?.submissionId);
  const detail = useSubmissionDetail(submissionId, 'ta');

  return (
    <SubmissionDetailView
      submission={detail.submission}
      loading={detail.loading}
      error={detail.error}
      backLinks={detail.backLinks}
      runHref={detail.runHref}
      submissionHref={detail.submissionHref}
      gradingPageHref={detail.gradingPageHref}
      canRerun={detail.canRerun}
      onRerun={detail.onRerun}
      isRerunning={detail.isRerunning}
      rerunError={detail.rerunError}
      submissionFileUrl={detail.submissionFileUrl}
    />
  );
}
