'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getGraderQueueItem,
  listGraderQueue,
  type GraderQueueDetailDto,
  type GraderQueueItemDto,
  type GraderQueueQuery,
  type GraderQueueResponseDto,
  type GraderQueueStudentStepDto,
  type GraderQueueTotalsDto,
} from '@/lib/api/grader-queue.api';
import { overrideStepGrade } from '@/lib/api/grade-overrides.api';
import { overrideStepAttempts } from '@/lib/api/student-overrides.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import {
  isSubmissionGraded,
  type GraderFilterOption,
  type GraderFilterTab,
  type GraderQueue,
  type GraderSortOption,
} from '@/app/components/assignment-grader/types';
import { stepLabel } from '@/app/components/assignment-grader/graderDisplay';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useSubmissionGrading } from './useSubmissionGrading';
import { actionErrors } from '@/lib/notifications';
import { isFetchedAhead } from '@/lib/api/sharedRequest';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { pollWhileVisible } from '@/lib/pollWhileVisible';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('grader-queue-more');

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
/** Load the next page once this few rows are left after the open one, so Next never waits */
const PREFETCH_ROWS = 5;
const LIVE_POLL_MS = 5000;
const LIVE_ERROR_MESSAGE = "Couldn't refresh submissions. Retrying automatically.";
/** The most rows the API sends at once */
const MAX_PAGE_SIZE = 100;

interface QueueList {
  /** Which filters this was loaded for; loading is "this is for other filters" */
  key: string;
  items: GraderQueueItemDto[];
  nextCursor: string | null;
  totals: GraderQueueTotalsDto;
  error: string | null;
}

interface LoadedDetail {
  step: StepResponseDto;
  attemptIds: number[];
  studentSteps: GraderQueueStudentStepDto[];
  canOverrideGrade: boolean;
}

interface Selection {
  solutionId: number | null;
  /** Where it was in the list, so the row that takes its place opens when it leaves */
  index: number;
  /** A row opened from outside the list, e.g. another of the student's steps */
  unlisted: GraderQueueItemDto | null;
}

const FIRST_ROW: Selection = { solutionId: null, index: 0, unlisted: null };
const NO_ROWS: GraderQueueItemDto[] = [];
const NO_TOTALS: GraderQueueTotalsDto = { needsGrading: 0, graded: 0 };

/** At least the first `count` rows of a list, for refreshing one that had more loaded. */
async function listRows(query: GraderQueueQuery, count: number): Promise<ApiResponse<GraderQueueResponseDto>> {
  const limit = count > PAGE_SIZE ? MAX_PAGE_SIZE : PAGE_SIZE;
  let res = await listGraderQueue({ ...query, limit });
  const items = res.success ? [...res.data.items] : [];
  while (res.success && res.data.nextCursor !== null && items.length < count) {
    res = await listGraderQueue({ ...query, limit, cursor: res.data.nextCursor });
    if (res.success) items.push(...res.data.items);
  }
  return res.success ? { ...res, data: { ...res.data, items } } : res;
}

/** What the grader covers; leave everything out for all of the user's courses. */
export interface GraderScope {
  courseId?: number;
  assignmentId?: number;
  stepId?: number;
}

function toStepOptions(steps: StepResponseDto[]): GraderFilterOption[] {
  return [...steps].sort((a, b) => a.order - b.order).map((step) => ({ id: step.id, title: stepLabel(step) }));
}

/**
 * The grader's list and open row, for every grader page. The server filters, sorts and pages the
 * list; an attempt's content and feedback load when its row is opened. `steps` are the steps of
 * the one assignment being graded, when there is just one.
 */
export function useGraderQueue(scope: GraderScope, steps?: StepResponseDto[]): GraderQueue {
  const { courseId, assignmentId, stepId } = scope;
  const [filterTab, setFilterTab] = useState<GraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<GraderSortOption>('recent');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState<number | null>(null);
  const [stepFilter, setStepFilter] = useState<number | null>(null);
  const [filterSteps, setFilterSteps] = useState<{ assignmentId: number; options: GraderFilterOption[] } | null>(null);

  // Live mode: work graded by hand, with new submissions added as they come in
  const [live, setLive] = useState(false);
  const [liveUpdatedAt, setLiveUpdatedAt] = useState<number | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [list, setList] = useState<QueueList | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [selection, setSelection] = useState<Selection>(FIRST_ROW);
  const [details, setDetails] = useState<Record<number, LoadedDetail>>({});
  // Step grades and extra attempts set or removed since the rows were listed, by solution id
  const [overrides, setOverrides] = useState<Record<number, number | null>>({});
  const [attemptOverrides, setAttemptOverrides] = useState<Record<number, number | null>>({});
  const [detailErrors, setDetailErrors] = useState<Record<number, string>>({});

  const grading = useSubmissionGrading(list?.items ?? NO_ROWS);
  const { applyUpdates, clearLatestUpdates, latestUpdates } = grading;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /** The row the list came with already open, so opening it doesn't ask again */
  const openedWithList = useRef<number | null>(null);
  /** Whether anything was graded since the list loaded, which a refresh may not know about yet */
  const hasGraded = useRef(false);
  const applyDetail = useCallback(
    ({ item, step, attempts, studentSteps, canOverrideGrade }: GraderQueueDetailDto) => {
      applyUpdates(attempts);
      setDetails((prev) => ({
        ...prev,
        [item.solutionId]: {
          step,
          studentSteps,
          canOverrideGrade,
          attemptIds: attempts.map((attempt) => attempt.id),
        },
      }));
    },
    [applyUpdates]
  );

  // ---------- The list ----------

  const query = useMemo<GraderQueueQuery>(
    () => ({
      courseId,
      assignmentId: assignmentId ?? assignmentFilter ?? undefined,
      stepId: stepId ?? stepFilter ?? undefined,
      manualOnly: live || undefined,
      state: filterTab,
      sort: sortBy,
      search: debouncedSearch || undefined,
      limit: PAGE_SIZE,
    }),
    [courseId, assignmentId, stepId, assignmentFilter, stepFilter, live, filterTab, sortBy, debouncedSearch]
  );
  const key = JSON.stringify([query, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    hasGraded.current = false;
    const load = () => listGraderQueue({ ...query, openFirst: true }).catch(() => null);

    // For a list that was fetched ahead: adds what came in since, and keeps the open row open
    const refresh = async (shown: GraderQueueResponseDto) => {
      const res = await load();
      if (cancelled || hasGraded.current || !res?.success) return;
      const { items, nextCursor, totals, first } = res.data;
      const openId = shown.first?.item.solutionId ?? null;
      if (first && (openId === null || openId === first.item.solutionId)) {
        if (openId === null) openedWithList.current = first.item.solutionId;
        applyDetail(first);
      }
      if (openId !== null) {
        setSelection((prev) => (prev === FIRST_ROW ? { ...FIRST_ROW, solutionId: openId } : prev));
      }
      // Unless more rows were loaded meanwhile
      setList((prev) =>
        prev?.key === key && prev.items.length === shown.items.length ? { ...prev, items, nextCursor, totals } : prev
      );
    };

    void load().then((res) => {
      if (cancelled) return;
      if (res?.success && isFetchedAhead(res)) timer = setTimeout(() => void refresh(res.data), 0);
      // The new list already has every change made since the last one
      clearLatestUpdates();
      setOverrides({});
      setAttemptOverrides({});
      setSelection(FIRST_ROW);
      const first = res?.success ? res.data.first : null;
      openedWithList.current = first?.item.solutionId ?? null;
      if (first) applyDetail(first);
      setList(
        res?.success
          ? { key, items: res.data.items, nextCursor: res.data.nextCursor, totals: res.data.totals, error: null }
          : {
              key,
              items: [],
              nextCursor: null,
              totals: NO_TOTALS,
              error: res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE,
            }
      );
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, key, clearLatestUpdates, applyDetail]);

  const loading = list?.key !== key;
  const nextCursor = loading ? null : list.nextCursor;

  const loadMore = useCallback(async () => {
    if (nextCursor === null) return;
    actionError.clear();
    setLoadingMore(true);
    const res = await listGraderQueue({ ...query, cursor: nextCursor }).catch(() => null);
    setLoadingMore(false);
    // The button stays in place to try again
    if (!res?.success) {
      actionError.show(res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE);
      return;
    }
    setList((prev) => {
      if (!prev || prev.key !== key) return prev;
      const known = new Set(prev.items.map((item) => item.solutionId));
      return {
        ...prev,
        items: [...prev.items, ...res.data.items.filter((item) => !known.has(item.solutionId))],
        nextCursor: res.data.nextCursor,
      };
    });
  }, [query, key, nextCursor]);

  // Rows with the changes made since they were listed. One that was just graded no longer
  // belongs in "Needs grading", so it leaves and the totals move with it.
  const withUpdate = (item: GraderQueueItemDto): GraderQueueItemDto => {
    const latest = latestUpdates[item.latest.id] ?? item.latest;
    const override = overrides[item.solutionId];
    const extraAttempts = attemptOverrides[item.solutionId];
    return {
      ...item,
      latest,
      gradeOverride: override === undefined ? item.gradeOverride : override,
      extraAttempts: extraAttempts === undefined ? item.extraAttempts : extraAttempts,
    };
  };
  const belongsInTab = (item: GraderQueueItemDto) => isSubmissionGraded(item.latest) === (filterTab === 'graded');
  const items = loading ? NO_ROWS : list.items.map(withUpdate);
  const rows = items.filter(belongsInTab);
  const moved = items.length - rows.length;
  const totals = list?.totals ?? NO_TOTALS;
  const towardGraded = filterTab === 'graded' ? -moved : moved;

  // ---------- The open row ----------

  const foundIndex = rows.findIndex((row) => row.solutionId === selection.solutionId);
  if (foundIndex >= 0 && foundIndex !== selection.index) {
    setSelection({ ...selection, index: foundIndex });
  }
  const isUnlisted = foundIndex < 0 && selection.unlisted !== null;
  const selectedIndex = isUnlisted
    ? -1
    : foundIndex >= 0
      ? foundIndex
      : Math.min(selection.index, rows.length - 1);
  const selected = isUnlisted && selection.unlisted ? withUpdate(selection.unlisted) : (rows[selectedIndex] ?? null);
  const selectedId = selected?.solutionId ?? null;

  useEffect(() => {
    const isOpened = selectedId === openedWithList.current;
    openedWithList.current = null;
    if (selectedId === null || isOpened) return;
    let cancelled = false;
    getGraderQueueItem(selectedId)
      .catch(() => null)
      .then((res) => {
        if (cancelled) return;
        if (!res?.success) {
          setDetailErrors((prev) => ({
            ...prev,
            [selectedId]: res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE,
          }));
          return;
        }
        const { item } = res.data;
        applyDetail(res.data);
        // The student may have handed in another attempt since the list loaded
        setList((prev) =>
          prev && { ...prev, items: prev.items.map((row) => (row.solutionId === selectedId ? item : row)) }
        );
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, reloadToken, applyDetail]);

  // ---------- Live mode ----------

  // While a grade is being saved an answer may not match the list, and a graded row stays
  // listed for as long as its notice shows
  const isSettling = grading.savingSubIds.size > 0 || grading.saveSuccessIds.size > 0;

  const pollLive = async (): Promise<void> => {
    if (!list || isSettling) return;
    const shown = list;
    const res = await listRows(query, shown.items.length).catch(() => null);
    // The list or the open row changed meanwhile; the next poll catches up
    const now = latestView.current;
    if (now.list !== shown || now.isSettling || now.selectedId !== selectedId) return;
    if (!res?.success) {
      setLiveError(LIVE_ERROR_MESSAGE);
      return;
    }
    const { items: newItems, nextCursor: newCursor, totals: newTotals } = res.data;
    setLiveError(null);
    setLiveUpdatedAt(Date.now());
    setList({ ...shown, items: newItems, nextCursor: newCursor, totals: newTotals, error: null });
    if (!selected) return;

    // The open work stays open when rows come in above it, and when someone else grades it
    const openId = selected.solutionId;
    const listed = newItems.find((item) => item.solutionId === openId);
    setSelection({ solutionId: openId, index: Math.max(selectedIndex, 0), unlisted: listed ? null : selected });
    const hasChanged = listed ? listed.latest.id !== selected.latest.id : !isUnlisted;
    if (!hasChanged) return;
    const detailRes = await getGraderQueueItem(openId).catch(() => null);
    if (!detailRes?.success) return;
    const { item } = detailRes.data;
    applyDetail(detailRes.data);
    setSelection((prev) => (prev.solutionId === openId && prev.unlisted ? { ...prev, unlisted: item } : prev));
  };

  // What is on screen now, for a poll to compare with what it started from
  const latestView = useRef({ list, isSettling, selectedId, pollLive });
  useEffect(() => {
    latestView.current = { list, isSettling, selectedId, pollLive };
  });

  const isPolling = live && !loading;
  useEffect(() => {
    if (!isPolling) return;
    // The list has only just loaded, so the first poll waits
    let isFirst = true;
    return pollWhileVisible(async () => {
      if (isFirst) setLiveUpdatedAt(Date.now());
      else await latestView.current.pollLive();
      isFirst = false;
      return false;
    }, LIVE_POLL_MS);
  }, [isPolling, key]);
  useErrorSnackbar('grader-live', isPolling ? liveError : null);

  const loaded = selectedId !== null ? details[selectedId] : undefined;
  const attempts = (loaded?.attemptIds ?? []).flatMap((id) => grading.submissions.find((s) => s.id === id) ?? []);

  const prefetchAfter = (index: number, remaining: number) => {
    if (remaining - index <= PREFETCH_ROWS && nextCursor !== null && !loadingMore) void loadMore();
  };

  const onSelect = (index: number) => {
    const row = rows[index];
    if (!row) return;
    setSelection({ solutionId: row.solutionId, index, unlisted: null });
    prefetchAfter(index, rows.length);
  };

  const onSaveGrade = (subId: number) => {
    hasGraded.current = true;
    void grading.handleSaveGrade(subId);
    prefetchAfter(selectedIndex, rows.length - 1);
  };

  const onOverrideGrade = async (grade: number | null) => {
    if (!selected) return null;
    const { solutionId, stepId: openStepId, studentId } = selected;
    hasGraded.current = true;
    const res = await overrideStepGrade(openStepId, studentId, grade).catch(() => null);
    if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
    setOverrides((prev) => ({ ...prev, [solutionId]: grade }));
    return null;
  };

  const onOverrideAttempts = async (extraAttempts: number | null) => {
    if (!selected) return null;
    const { solutionId, stepId: openStepId, studentId } = selected;
    hasGraded.current = true;
    const res = await overrideStepAttempts(openStepId, studentId, extraAttempts).catch(() => null);
    if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
    setAttemptOverrides((prev) => ({ ...prev, [solutionId]: extraAttempts }));
    return null;
  };

  // ---------- Filters ----------

  useEffect(() => {
    if (assignmentFilter === null) return;
    let cancelled = false;
    getSteps(assignmentFilter)
      .then((res) => {
        if (!cancelled && res.success) {
          setFilterSteps({ assignmentId: assignmentFilter, options: toStepOptions(res.data) });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [assignmentFilter]);

  let stepOptions: GraderFilterOption[] = [];
  if (steps) stepOptions = toStepOptions(steps);
  else if (filterSteps && filterSteps.assignmentId === assignmentFilter) stepOptions = filterSteps.options;

  const justGraded = [...(list?.items ?? NO_ROWS), ...(selection.unlisted ? [selection.unlisted] : [])].find((item) =>
    grading.saveSuccessIds.has(item.latest.id)
  );

  return {
    live,
    onLiveChange: (next) => {
      setLive(next);
      setLiveError(null);
      if (next) setFilterTab('needs-grading');
    },
    liveUpdatedAt: live ? liveUpdatedAt : null,

    filterTab,
    onFilterTabChange: setFilterTab,
    sortBy,
    onSortByChange: setSortBy,
    search,
    onSearchChange: setSearch,
    assignmentFilter,
    onAssignmentFilterChange: (next) => {
      setAssignmentFilter(next);
      setStepFilter(null);
    },
    stepFilter,
    onStepFilterChange: setStepFilter,
    stepOptions,

    rows,
    totals: {
      needsGrading: totals.needsGrading - towardGraded,
      graded: totals.graded + towardGraded,
    },
    loading,
    error: loading ? null : list.error,
    onRetry: () => setReloadToken((token) => token + 1),
    hasMore: nextCursor !== null,
    loadingMore,
    onLoadMore: () => void loadMore(),

    selected,
    selectedIndex,
    onSelect,
    onOpenStep: (item) => setSelection({ solutionId: item.solutionId, index: Math.max(selectedIndex, 0), unlisted: item }),
    detail:
      loaded && attempts.length > 0
        ? {
            step: loaded.step,
            canOverrideGrade: loaded.canOverrideGrade,
            attempts,
            studentSteps: loaded.studentSteps.map((s) => ({ ...s, item: s.item && withUpdate(s.item) })),
          }
        : null,
    detailError: selectedId !== null ? (detailErrors[selectedId] ?? null) : null,
    justGradedName: justGraded?.studentName ?? null,

    gradeDrafts: grading.gradeDrafts,
    savingSubIds: grading.savingSubIds,
    saveErrors: grading.saveErrors,
    gradingTimelines: grading.gradingTimelines,
    gradingClockOffsetMs: grading.gradingClockOffsetMs,
    regradingSubIds: grading.regradingSubIds,
    regradeErrors: grading.regradeErrors,
    onDraftChange: grading.handleDraftChange,
    onSaveGrade,
    onOverrideGrade,
    onOverrideAttempts,
    onRegrade: (subId) => {
      // Keep this work open once it is graded and leaves the list, so its result shows
      if (selected) {
        setSelection({
          solutionId: selected.solutionId,
          index: Math.max(selectedIndex, 0),
          unlisted: selected,
        });
      }
      return grading.handleRegrade(subId);
    },
  };
}
