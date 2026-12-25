'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  getSimilaritySummary,
  listSimilarityGroups,
  removeSimilarityFlag,
  requestSimilarityScan,
  setSimilarityGroupStatus,
  type SimilarityFlagStatus,
  type SimilarityGroupDto,
  type SimilarityGroupsDto,
  type SimilaritySummaryDto,
} from '@/lib/api/similarity.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { actionErrors } from '@/lib/notifications';
import { groupId, type SimilarityFilters } from '@/app/components/similarity/types';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('assignment-similarity');

const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;
/** How often, and how long, a check that was asked for is waited on */
const SCAN_POLL_MS = 1500;
const SCAN_WAIT_MS = 60_000;

interface LoadedGroups {
  /** The filters and page this is for; anything else means a load is in flight */
  key: string;
  page: SimilarityGroupsDto | null;
  error: string | null;
}

/**
 * The similarity page of an assignment: groups to review a page at a time (filtered on the
 * server), how each step's last check went, and reviewing. What the user may do comes from
 * the server.
 */
export function useAssignmentSimilarity(assignmentId: number) {
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [summary, setSummary] = useState<SimilaritySummaryDto | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [filters, setFilters] = useState<SimilarityFilters>({
    status: 'OPEN',
    stepId: null,
    source: null,
    search: '',
  });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [groups, setGroups] = useState<LoadedGroups | null>(null);
  // Bumped after a change to load again. Not in the key, so the list stays up meanwhile
  const [reloadToken, setReloadToken] = useState(0);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  /** The scan each step had when a new one was asked for */
  const [waitingScans, setWaitingScans] = useState<Record<number, { scannedAt: string | null; until: number }>>({});

  const { status, stepId, source } = filters;
  const key = JSON.stringify([assignmentId, status, stepId, source, search, page]);

  useEffect(() => {
    let cancelled = false;
    getAssignmentById(assignmentId)
      .then((res) => {
        if (!cancelled && res.success) setAssignment(res.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  // The search runs once typing pauses
  const typedSearch = filters.search;
  useEffect(() => {
    if (typedSearch === search) return;
    const timer = setTimeout(() => {
      setSearch(typedSearch);
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typedSearch, search]);

  useEffect(() => {
    let cancelled = false;
    listSimilarityGroups(assignmentId, {
      status,
      stepId: stepId ?? undefined,
      source: source ?? undefined,
      search: search.trim() || undefined,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setGroups({ key, page: null, error: res.error.message });
        } else if (page > res.data.totalPages) {
          // The last page emptied: show the new last page
          setPage(res.data.totalPages);
        } else {
          setGroups({ key, page: res.data, error: null });
        }
      })
      .catch(() => {
        if (!cancelled) setGroups({ key, page: null, error: SERVER_UNREACHABLE_MESSAGE });
      });
    return () => {
      cancelled = true;
    };
  }, [key, assignmentId, status, stepId, source, search, page, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    getSimilaritySummary(assignmentId)
      .then((res) => {
        if (cancelled) return;
        if (res.success) setSummary(res.data);
        setSummaryError(res.success ? null : res.error.message);
      })
      .catch(() => {
        if (!cancelled) setSummaryError(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, reloadToken]);
  useErrorSnackbar('similarity-summary', summary ? summaryError : null);

  // A step is being checked until its scan is newer than the one it had
  const scannedAt = (id: number) => summary?.steps.find((step) => step.stepId === id)?.scan?.scannedAt ?? null;
  const scanningStepIds = Object.entries(waitingScans)
    .filter(([id, scan]) => scannedAt(Number(id)) === scan.scannedAt)
    .map(([id]) => Number(id));
  const isScanning = scanningStepIds.length > 0;

  useEffect(() => {
    if (!isScanning) return;
    const timer = setInterval(() => {
      setReloadToken((n) => n + 1);
      setWaitingScans((scans) => {
        const left = Object.entries(scans).filter(([, scan]) => scan.until > Date.now());
        if (left.length === Object.keys(scans).length) return scans;
        actionError.show('The similarity check is still running. Refresh the page shortly to see results.');
        return Object.fromEntries(left);
      });
    }, SCAN_POLL_MS);
    return () => clearInterval(timer);
  }, [isScanning]);

  const onFiltersChange = useCallback((changes: Partial<SimilarityFilters>) => {
    setFilters((prev) => ({ ...prev, ...changes }));
    if (!('search' in changes)) setPage(1);
  }, []);

  /** Runs a change and loads the list again. Also after a failure: someone else may have been first. */
  const change = useCallback(async (group: SimilarityGroupDto, send: () => Promise<ApiResponse<true>>) => {
    actionError.clear();
    setBusyGroupId(groupId(group));
    const res = await send().catch(() => null);
    if (!res?.success) actionError.show(res?.error.message ?? SERVER_UNREACHABLE_MESSAGE);
    setBusyGroupId(null);
    setReloadToken((n) => n + 1);
  }, []);

  const onReview = useCallback(
    (group: SimilarityGroupDto, next: SimilarityFlagStatus, solutionId?: number) =>
      void change(group, () =>
        setSimilarityGroupStatus(group.stepId, group.groupKey, { from: group.status, status: next, solutionId })
      ),
    [change]
  );

  const onRemoveFlag = useCallback(
    (group: SimilarityGroupDto, flagId: number) => void change(group, () => removeSimilarityFlag(flagId)),
    [change]
  );

  const onCheckNow = useCallback(
    async (id: number, lastScannedAt: string | null) => {
      actionError.clear();
      setWaitingScans((scans) => ({ ...scans, [id]: { scannedAt: lastScannedAt, until: Date.now() + SCAN_WAIT_MS } }));
      const res = await requestSimilarityScan(id).catch(() => null);
      if (res?.success) return;
      actionError.show(res?.error.message ?? SERVER_UNREACHABLE_MESSAGE);
      setWaitingScans((scans) => Object.fromEntries(Object.entries(scans).filter(([step]) => Number(step) !== id)));
    },
    []
  );

  const current = groups?.key === key ? groups : null;
  return {
    assignment,
    summary,
    /** Only when there is nothing to show; later failures are a snackbar */
    summaryError: summary ? null : summaryError,
    filters,
    onFiltersChange,
    groups: current?.page?.items ?? [],
    total: current?.page?.total ?? 0,
    page,
    totalPages: current?.page?.totalPages ?? 1,
    pageSize: PAGE_SIZE,
    onPageChange: setPage,
    loading: current === null,
    error: current?.error ?? null,
    onRetry: () => {
      setGroups(null);
      setReloadToken((n) => n + 1);
    },
    onChanged: () => setReloadToken((n) => n + 1),
    busyGroupId,
    onReview,
    onRemoveFlag,
    scanningStepIds,
    onCheckNow: (id: number) => void onCheckNow(id, scannedAt(id)),
  };
}
