'use client';

import { useParams } from 'next/navigation';
import { SubmissionDetailView } from '@/app/components/grading-runs';
import { useSubmissionDetail } from '@/lib/hooks/useSubmissionDetail';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

export default function TeacherSubmissionPage() {
  const params = useParams();
  const submissionId = Number(params?.submissionId);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const detail = useSubmissionDetail(submissionId, 'teacher');

  return (
    <>
      <SubmissionDetailView
        submission={detail.submission}
        loading={detail.loading}
        error={detail.error}
        onRetry={detail.onRetry}
        backLinks={detail.backLinks}
        runHref={detail.runHref}
        submissionHref={detail.submissionHref}
        gradingPageHref={detail.gradingPageHref}
        canRerun={detail.canRerun}
        onRerun={detail.onRerun}
        isRerunning={detail.isRerunning}
        submissionFileUrl={detail.submissionFileUrl}
        onBrowseFiles={
          detail.hasZip ? () => onBrowseFiles(submissionId, `Submission #${submissionId}`) : undefined
        }
      />
      {filesModal}
    </>
  );
}
