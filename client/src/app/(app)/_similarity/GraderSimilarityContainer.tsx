'use client';

import { useCallback, useState } from 'react';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { useFlagSimilarityForm } from '@/lib/hooks/useFlagSimilarityForm';
import { useSolutionSimilarity } from '@/lib/hooks/useSolutionSimilarity';
import { FlagSimilarityModal, SubmissionSimilarity, type SubmissionPair } from '@/app/components/similarity';
import { SimilarityCompareModalContainer } from './SimilarityCompareModalContainer';

interface GraderSimilarityProps {
  item: GraderQueueItemDto;
  role: 'teacher' | 'ta';
  /** The course is archived: flags can be looked at but not added */
  readOnly: boolean;
}

function GraderSimilarityContainer({ item, role, readOnly }: GraderSimilarityProps) {
  const { similarity, reload } = useSolutionSimilarity(item.solutionId);
  const [compared, setCompared] = useState<SubmissionPair | null>(null);
  const [isFlagging, setIsFlagging] = useState(false);
  const onCloseCompare = useCallback(() => setCompared(null), []);
  const onCloseFlag = useCallback(() => setIsFlagging(false), []);

  return (
    <>
      <SubmissionSimilarity
        similarity={similarity}
        similarityHref={`/${role}/courses/${item.courseId}/assignments/${item.assignmentId}/similarity`}
        onCompare={setCompared}
        onFlag={readOnly ? undefined : () => setIsFlagging(true)}
      />
      {compared && (
        <SimilarityCompareModalContainer pair={compared} onChanged={reload} onClose={onCloseCompare} />
      )}
      {isFlagging && <FlagModal item={item} onFlagged={reload} onClose={onCloseFlag} />}
    </>
  );
}

function FlagModal({
  item,
  onFlagged,
  onClose,
}: {
  item: GraderQueueItemDto;
  onFlagged: () => void;
  onClose: () => void;
}) {
  const form = useFlagSimilarityForm({
    stepId: item.stepId,
    solutionId: item.solutionId,
    onFlagged,
    onClose,
  });
  return <FlagSimilarityModal {...form} studentName={item.studentName} onClose={onClose} />;
}

/** For the grader's `similarity` slot. Work by course staff is never compared or flagged. */
const slotFor = (role: 'teacher' | 'ta') =>
  function GraderSimilaritySlot(item: GraderQueueItemDto, readOnly: boolean) {
    if (item.isStaffSubmission) return null;
    return <GraderSimilarityContainer key={item.solutionId} item={item} role={role} readOnly={readOnly} />;
  };

export const teacherGraderSimilarity = slotFor('teacher');
export const taGraderSimilarity = slotFor('ta');
