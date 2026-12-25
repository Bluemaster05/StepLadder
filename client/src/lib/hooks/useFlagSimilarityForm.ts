'use client';

import { useEffect, useState } from 'react';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { flagSimilarity, listSimilarityStudents, type SimilarityStudentDto } from '@/lib/api/similarity.api';
import { notifySuccess } from '@/lib/notifications';

interface UseFlagSimilarityFormOptions {
  stepId: number;
  solutionId: number;
  onFlagged: () => void;
  onClose: () => void;
}

/**
 * Flagging a student's work by hand: as similar to another student's, or by itself with a
 * note. Mount it fresh each time the dialog opens.
 */
export function useFlagSimilarityForm({ stepId, solutionId, onFlagged, onClose }: UseFlagSimilarityFormOptions) {
  const [students, setStudents] = useState<SimilarityStudentDto[] | null>(null);
  const [otherSolutionId, setOtherSolutionId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSimilarityStudents(stepId)
      .then((res) => {
        if (cancelled) return;
        if (res.success) setStudents(res.data.filter((student) => student.solutionId !== solutionId));
        else setError(res.error.message);
      })
      .catch(() => {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [stepId, solutionId]);

  const onSubmit = async () => {
    setError(null);
    setIsSaving(true);
    const res = await flagSimilarity(stepId, {
      solutionAId: solutionId,
      solutionBId: otherSolutionId ?? undefined,
      note: note.trim() || undefined,
    }).catch(() => null);
    setIsSaving(false);
    if (!res?.success) {
      setError(res?.error.message ?? SERVER_UNREACHABLE_MESSAGE);
      return;
    }
    // COPY-AUDIT: claude-opus
    notifySuccess('Flag added');
    onFlagged();
    onClose();
  };

  return {
    /** Null while they load */
    students,
    otherSolutionId,
    onOtherChange: setOtherSolutionId,
    note,
    onNoteChange: setNote,
    canSubmit: !isSaving && (otherSolutionId !== null || note.trim() !== ''),
    isSaving,
    error,
    onSubmit: () => void onSubmit(),
  };
}

export type FlagSimilarityForm = ReturnType<typeof useFlagSimilarityForm>;
