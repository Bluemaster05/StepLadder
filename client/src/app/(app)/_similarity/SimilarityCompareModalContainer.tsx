'use client';

import type { SimilarityGroupMemberDto } from '@/lib/api/similarity.api';
import { submissionFileUrl } from '@/lib/submissionFiles';
import { useSimilarityCompare } from '@/lib/hooks/useSimilarityCompare';
import { SimilarityCompareModal, type SubmissionPair } from '@/app/components/similarity';

export interface SimilarityCompareModalContainerProps {
  pair: SubmissionPair;
  /** The rest of the group, to pick others from */
  members?: SimilarityGroupMemberDto[];
  onChanged: () => void;
  onClose: () => void;
}

const NO_MEMBERS: SimilarityGroupMemberDto[] = [];

/** Compares two submissions. Mount it when it opens, so every opening starts fresh. */
export function SimilarityCompareModalContainer({
  pair,
  members = NO_MEMBERS,
  onChanged,
  onClose,
}: SimilarityCompareModalContainerProps) {
  const state = useSimilarityCompare(pair, onChanged);
  return <SimilarityCompareModal {...state} members={members} fileUrl={submissionFileUrl} onClose={onClose} />;
}
