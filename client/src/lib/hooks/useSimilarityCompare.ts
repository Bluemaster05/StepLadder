'use client';

import { useEffect, useState } from 'react';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  compareSubmissionFiles,
  compareSubmissions,
  setSimilarityFlagStatus,
  type SimilarityComparisonDto,
  type SimilarityFileComparisonDto,
  type SimilarityFlagStatus,
} from '@/lib/api/similarity.api';
import { actionErrors } from '@/lib/notifications';
import type { SubmissionPair } from '@/app/components/similarity/types';

const actionError = actionErrors('similarity-compare');

/** What a request found, and which request it was: anything else means a load is in flight. */
interface Loaded<T> {
  key: string;
  data: T | null;
  error: string | null;
}

/** Two submissions side by side: which files match, the file being looked at, and the review. */
export function useSimilarityCompare(initial: SubmissionPair, onChanged: () => void) {
  const [pair, setPair] = useState(initial);
  const [comparison, setComparison] = useState<Loaded<SimilarityComparisonDto> | null>(null);
  const [file, setFile] = useState<Loaded<SimilarityFileComparisonDto> | null>(null);
  const [fileIndex, setFileIndex] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const { submissionAId, submissionBId } = pair;
  const pairKey = `${submissionAId}:${submissionBId}:${reloadToken}`;
  useEffect(() => {
    let cancelled = false;
    compareSubmissions(submissionAId, submissionBId)
      .then((res) => {
        if (cancelled) return;
        setComparison({
          key: pairKey,
          data: res.success ? res.data : null,
          error: res.success ? null : res.error.message,
        });
      })
      .catch(() => {
        if (!cancelled) setComparison({ key: pairKey, data: null, error: SERVER_UNREACHABLE_MESSAGE });
      });
    return () => {
      cancelled = true;
    };
  }, [pairKey, submissionAId, submissionBId]);

  const current = comparison?.key === pairKey ? comparison : null;
  const files = current?.data?.files;
  const chosen = files?.[fileIndex];
  const fileA = chosen?.fileA;
  const fileB = chosen?.fileB;
  const fileKey = chosen ? JSON.stringify([pairKey, fileA, fileB]) : null;
  useEffect(() => {
    if (fileKey === null || fileA === undefined || fileB === undefined) return;
    let cancelled = false;
    compareSubmissionFiles({ submissionAId, submissionBId, fileA, fileB })
      .then((res) => {
        if (cancelled) return;
        setFile({
          key: fileKey,
          data: res.success ? res.data : null,
          error: res.success ? null : res.error.message,
        });
      })
      .catch(() => {
        if (!cancelled) setFile({ key: fileKey, data: null, error: SERVER_UNREACHABLE_MESSAGE });
      });
    return () => {
      cancelled = true;
    };
  }, [fileKey, submissionAId, submissionBId, fileA, fileB]);

  const onReview = async (status: SimilarityFlagStatus) => {
    const flag = current?.data?.flag;
    if (!flag) return;
    actionError.clear();
    setIsSaving(true);
    const res = await setSimilarityFlagStatus(flag.flagId, status).catch(() => null);
    setIsSaving(false);
    if (!res?.success) {
      actionError.show(res?.error.message ?? SERVER_UNREACHABLE_MESSAGE);
      return;
    }
    setComparison((prev) =>
      prev?.data?.flag ? { ...prev, data: { ...prev.data, flag: { ...prev.data.flag, status } } } : prev
    );
    onChanged();
  };

  const currentFile = file?.key === fileKey ? file : null;
  return {
    pair,
    onPairChange: (next: SubmissionPair) => {
      setPair(next);
      setFileIndex(0);
    },
    comparison: current?.data ?? null,
    error: current?.error ?? null,
    fileIndex,
    onFileChange: setFileIndex,
    file: currentFile?.data ?? null,
    /** Tells one file's view from the next, so scrolling and opened lines start over */
    fileKey,
    fileError: currentFile?.error ?? null,
    onRetry: () => setReloadToken((n) => n + 1),
    isSaving,
    onReview: (status: SimilarityFlagStatus) => void onReview(status),
  };
}

export type SimilarityCompareState = ReturnType<typeof useSimilarityCompare>;
