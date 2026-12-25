'use client';

import { useCallback, useState } from 'react';
import { useParams } from 'next/navigation';
import type { SimilarityGroupDto } from '@/lib/api/similarity.api';
import { useAssignmentSimilarity } from '@/lib/hooks/useAssignmentSimilarity';
import { AssignmentSimilarityView } from '@/app/components/similarity';
import { SimilarityCompareModalContainer } from './SimilarityCompareModalContainer';

/** The similarity page, the same for teachers and TAs: the server says who may review. */
export function AssignmentSimilarityContainer({ role }: { role: 'teacher' | 'ta' }) {
  const params = useParams();
  const assignmentId = Number(params.assignmentId);
  const assignmentHref = `/${role}/courses/${params.courseId}/assignments/${assignmentId}`;
  const { onChanged, ...state } = useAssignmentSimilarity(assignmentId);
  // As it was when opened: the list may load again behind the dialog
  const [compared, setCompared] = useState<SimilarityGroupDto | null>(null);
  const onCloseCompare = useCallback(() => setCompared(null), []);

  return (
    <AssignmentSimilarityView
      {...state}
      assignmentHref={assignmentHref}
      graderHref={`${assignmentHref}/grader`}
      onCompare={setCompared}
      compareModal={
        compared?.topPair && (
          <SimilarityCompareModalContainer
            pair={compared.topPair}
            members={compared.members}
            onChanged={onChanged}
            onClose={onCloseCompare}
          />
        )
      }
    />
  );
}
