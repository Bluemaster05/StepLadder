'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getGraderQueueItem,
  getGraderStudentWork,
  listGraderQueue,
  type GraderQueueDetailDto,
  type GraderQueueItemDto,
  type GraderQueueQuery,
  type GraderQueueResponseDto,
  type GraderQueueTotalsDto,
  type GraderStudentWorkDto,
} from '@/lib/api/grader-queue.api';
import { overrideStepGrade } from '@/lib/api/grade-overrides.api';
import { overrideStepAttempts } from '@/lib/api/student-overrides.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import {
  isSubmissionGraded,
  type GraderDetail,
  type GraderFilterOption,
  type GraderFocus,
  type GraderQueue,
  type GraderSortOption,
} from '@/app/components/assignment-grader/types';
import {
  initialSteps,
  itemsOf,
  nextSteps,
  stepLabel,
  withItems,
} from '@/app/components/assignment-grader/graderDisplay';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useSubmissionGrading } from './useSubmissionGrading';
import { useGraderLocation } from './useGraderLocation';
import { useGraderStudents } from './useGraderStudents';
import { actionErrors, notifySuccess } from '@/lib/notifications';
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

interface LoadedStudent {
  key: string;
  work: GraderStudentWorkDto | null;
  error: string | null;
}

interface LoadedDetail {
  step: StepResponseDto;
  attemptIds: number[];
}

const NO_ROWS: GraderQueueItemDto[] = [];
const NO_TOTALS: GraderQueueTotalsDto = { needsGrading: 0, graded: 0 };
const NO_STEPS: ReadonlySet<number> = new Set();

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

function replaceRow(items: GraderQueueItemDto[], item: GraderQueueItemDto): GraderQueueItemDto[] {
  return items.map((row) => (row.solutionId === item.solutionId ? item : row));
}

/**
 * The grader's lists and the open student, for every grader page. The server filters, sorts and
 * pages the lists; an attempt's content and feedback load when its step is opened. `steps` are
 * the steps of the one assignment being graded, when there is just one.
 */
export function useGraderQueue(scope: GraderScope, steps?: StepResponseDto[]): GraderQueue {
  const { courseId, assignmentId, stepId } = scope;
  const { view, open, setView, openStudent, closeStudent } = useGraderLocation();
  // The students view keeps the needs grading list, for the count in its tab
  const state = view === 'graded' ? 'graded' : 'needs-grading';
  const [sorts, setSorts] = useState<Record<typeof state, GraderSortOption>>({
    'needs-grading': 'waiting',
    graded: 'recent',
  });
  const sortBy = sorts[state];
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<number | null>(null);
  const [assignmentFilter, setAssignmentFilter] = useState<number | null>(null);
  const [stepFilter, setStepFilter] = useState<number | null>(null);
  const [filterSteps, setFilterSteps] = useState<{ assignmentId: number; options: GraderFilterOption[] } | null>(null);

  // Live mode: work graded by hand, with new submissions added as they come in
  const [isLiveOn, setIsLiveOn] = useState(false);
  const live = isLiveOn && view === 'needs-grading';
  const [liveError, setLiveError] = useState<string | null>(null);

  const [list, setList] = useState<QueueList | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const [loadedStudent, setLoadedStudent] = useState<LoadedStudent | null>(null);
  const [studentReload, setStudentReload] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(NO_STEPS);
  const [focus, setFocus] = useState<GraderFocus | null>(null);
  const [details, setDetails] = useState<Record<number, LoadedDetail>>({});
  const [detailErrors, setDetailErrors] = useState<Record<number, string>>({});
  // Step grades and extra attempts set or removed since the rows were listed, by solution id
  const [overrides, setOverrides] = useState<Record<number, number | null>>({});
  const [attemptOverrides, setAttemptOverrides] = useState<Record<number, number | null>>({});

  const trackedRows = useMemo(
    () => [...(list?.items ?? NO_ROWS), ...(loadedStudent?.work ? itemsOf(loadedStudent.work) : NO_ROWS)],
    [list, loadedStudent]
  );
  const grading = useSubmissionGrading(trackedRows);
  const { applyUpdates, clearLatestUpdates, latestUpdates } = grading;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /** Whether anything was graded since the list loaded, which a refresh may not know about yet */
  const hasGraded = useRef(false);

  // ---------- The list of submissions ----------

  const scopeQuery = useMemo(
    () => ({
      courseId: courseId ?? courseFilter ?? undefined,
      assignmentId: assignmentId ?? assignmentFilter ?? undefined,
      stepId: stepId ?? stepFilter ?? undefined,
      search: debouncedSearch || undefined,
    }),
    [courseId, courseFilter, assignmentId, assignmentFilter, stepId, stepFilter, debouncedSearch]
  );
  const query = useMemo<GraderQueueQuery>(
    () => ({ ...scopeQuery, manualOnly: live || undefined, state, sort: sortBy, limit: PAGE_SIZE }),
    [scopeQuery, live, state, sortBy]
  );
  const key = JSON.stringify([query, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    hasGraded.current = false;
    const load = () => listGraderQueue(query).catch(() => null);

    // For a list that was fetched ahead: adds what came in since
    const refresh = async (shown: GraderQueueResponseDto) => {
      const res = await load();
      if (cancelled || hasGraded.current || !res?.success) return;
      const { items, nextCursor, totals } = res.data;
      // Unless more rows were loaded meanwhile
      setList((prev) =>
        prev?.key === key && prev.items.length === shown.items.length ? { ...prev, items, nextCursor, totals } : prev
      );
    };

    void load().then((res) => {
      if (cancelled) return;
      if (res?.success && isFetchedAhead(res)) timer = setTimeout(() => void refresh(res.data), 0);
      // The new list already has every change made before it was asked for
      if (!hasGraded.current) {
        clearLatestUpdates();
        setOverrides({});
        setAttemptOverrides({});
      }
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
  }, [query, key, clearLatestUpdates]);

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
  const items = loading ? NO_ROWS : list.items.map(withUpdate);
  const rows = items.filter((item) => isSubmissionGraded(item.latest) === (state === 'graded'));
  const moved = items.length - rows.length;
  const totals = list?.totals ?? NO_TOTALS;
  const towardGraded = state === 'graded' ? -moved : moved;

  const prefetchAfter = (index: number, remaining: number) => {
    if (remaining - index <= PREFETCH_ROWS && nextCursor !== null && !loadingMore) void loadMore();
  };

  // ---------- The list of students ----------

  const students = useGraderStudents(scopeQuery, { enabled: view === 'students', paused: open !== null });

  // ---------- The open student ----------

  const openCourseId = open?.courseId;
  const openStudentId = open?.studentId;
  const studentKey = open ? `${openCourseId}-${openStudentId}-${studentReload}` : null;

  // A closed student is loaded afresh the next time
  if (!studentKey && loadedStudent) setLoadedStudent(null);

  /** Steps being loaded, so opening one twice asks once */
  const requested = useRef(new Set<number>());

  useEffect(() => {
    if (!openCourseId || !openStudentId || !studentKey) return;
    let cancelled = false;
    getGraderStudentWork(openStudentId, { courseId: openCourseId, assignmentId })
      .catch(() => null)
      .then((res) => {
        if (cancelled) return;
        requested.current.clear();
        setDetails({});
        setDetailErrors({});
        setLoadedStudent({
          key: studentKey,
          work: res?.success ? res.data : null,
          error: res?.success ? null : (res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [openCourseId, openStudentId, assignmentId, studentKey]);

  const shownStudent = loadedStudent?.key === studentKey ? loadedStudent : null;
  const work = shownStudent?.work ? withItems(shownStudent.work, withUpdate) : null;

  // Arriving at a student, or at another of their steps, opens the work to grade
  const arrivedAt = work && open ? `${studentKey}-${open.solutionId}` : null;
  const [arrivedFor, setArrivedFor] = useState<string | null>(null);
  if (arrivedAt !== arrivedFor) {
    setArrivedFor(arrivedAt);
    if (work && open) {
      const start = initialSteps(work, open.solutionId);
      setExpanded(new Set(start));
      setFocus(open.solutionId !== null && start.length > 0 ? { stepId: start[0] } : null);
    }
  }

  const applyDetail = useCallback(
    ({ item, step, attempts }: GraderQueueDetailDto) => {
      applyUpdates(attempts);
      setDetails((prev) => ({
        ...prev,
        [item.solutionId]: { step, attemptIds: attempts.map((attempt) => attempt.id) },
      }));
      // The student may have handed in another attempt since these loaded
      setList((prev) => prev && { ...prev, items: replaceRow(prev.items, item) });
      setLoadedStudent((prev) =>
        prev?.work
          ? { ...prev, work: withItems(prev.work, (old) => (old.solutionId === item.solutionId ? item : old)) }
          : prev
      );
    },
    [applyUpdates]
  );

  const loadDetail = useCallback(
    async (solutionId: number) => {
      if (requested.current.has(solutionId)) return;
      requested.current.add(solutionId);
      setDetailErrors((prev) => {
        const next = { ...prev };
        delete next[solutionId];
        return next;
      });
      const res = await getGraderQueueItem(solutionId).catch(() => null);
      // Another student was opened meanwhile
      if (!requested.current.has(solutionId)) return;
      if (res?.success) {
        applyDetail(res.data);
        return;
      }
      requested.current.delete(solutionId);
      setDetailErrors((prev) => ({
        ...prev,
        [solutionId]: res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE,
      }));
    },
    [applyDetail]
  );

  const expandedSolutionIds = (work ? itemsOf(work) : [])
    .filter((item) => expanded.has(item.stepId))
    .map((item) => item.solutionId)
    .join();
  useEffect(() => {
    if (!expandedSolutionIds) return;
    expandedSolutionIds.split(',').forEach((id) => void loadDetail(Number(id)));
  }, [expandedSolutionIds, loadDetail]);

  const shownDetails: Record<number, GraderDetail> = {};
  if (work) {
    const byId = new Map(grading.submissions.map((submission) => [submission.id, submission]));
    for (const [id, { step, attemptIds }] of Object.entries(details)) {
      const attempts = attemptIds.flatMap((attemptId) => byId.get(attemptId) ?? []);
      if (attempts.length > 0) shownDetails[Number(id)] = { step, attempts };
    }
  }

  // ---------- Moving through the lists ----------

  const rowIndex = open?.solutionId ? rows.findIndex((row) => row.solutionId === open.solutionId) : -1;
  const openRow = (row: GraderQueueItemDto) => {
    openStudent({ courseId: row.courseId, studentId: row.studentId, solutionId: row.solutionId });
    prefetchAfter(rows.indexOf(row), rows.length);
  };

  const studentIndex = open
    ? students.rows.findIndex((row) => row.courseId === open.courseId && row.studentId === open.studentId)
    : -1;
  const openStudentRow = (row: { courseId: number; studentId: number }) =>
    openStudent({ courseId: row.courseId, studentId: row.studentId, solutionId: null });

  // Next at the end of a page opens the first student of the following one, once it is here
  const [pendingEdge, setPendingEdge] = useState<'first' | 'last' | null>(null);
  const edgeRow = pendingEdge === 'last' ? students.rows[students.rows.length - 1] : students.rows[0];
  const openEdge = useRef(openStudentRow);
  useEffect(() => {
    openEdge.current = openStudentRow;
  });
  useEffect(() => {
    if (!pendingEdge || students.loading) return;
    // Cleared after the page's own rows arrive; a failed page leaves the open student as it is
    const timer = setTimeout(() => {
      setPendingEdge(null);
      if (edgeRow) openEdge.current(edgeRow);
    }, 0);
    return () => clearTimeout(timer);
  }, [pendingEdge, students.loading, edgeRow]);

  const isStudentView = view === 'students';
  const turnPage = (edge: 'first' | 'last') => {
    setPendingEdge(edge);
    students.onPageChange(students.page + (edge === 'first' ? 1 : -1));
  };
  const step = (offset: 1 | -1): (() => void) | null => {
    if (!isStudentView) {
      const row = rowIndex < 0 ? undefined : rows[rowIndex + offset];
      return row ? () => openRow(row) : null;
    }
    if (studentIndex < 0) return null;
    const row = students.rows[studentIndex + offset];
    if (row) return () => openStudentRow(row);
    const hasPage = offset === 1 ? students.page < students.totalPages : students.page > 1;
    return hasPage ? () => turnPage(offset === 1 ? 'first' : 'last') : null;
  };

  const shownTotals = {
    needsGrading: totals.needsGrading - towardGraded,
    graded: totals.graded + towardGraded,
  };
  const position = isStudentView
    ? studentIndex < 0
      ? null
      : `${(students.page - 1) * students.pageSize + studentIndex + 1} of ${students.total}`
    : rowIndex < 0
      ? null
      : `${rowIndex + 1} of ${state === 'graded' ? shownTotals.graded : shownTotals.needsGrading}`;

  // ---------- Live mode ----------

  // While a grade is being saved, and just after, an answer may not match the list
  const isSettling = grading.savingSubIds.size > 0 || grading.saveSuccessIds.size > 0;

  const pollLive = async (): Promise<void> => {
    if (!list || isSettling) return;
    const shown = list;
    const res = await listRows(query, shown.items.length).catch(() => null);
    // The list changed meanwhile; the next poll catches up
    const now = latestView.current;
    if (now.list !== shown || now.isSettling) return;
    if (!res?.success) {
      setLiveError(LIVE_ERROR_MESSAGE);
      return;
    }
    const { items: newItems, nextCursor: newCursor, totals: newTotals } = res.data;
    setLiveError(null);
    setList({ ...shown, items: newItems, nextCursor: newCursor, totals: newTotals, error: null });

    // Steps that are open show a new attempt, or a grade someone else gave
    const wasListed = new Set(shown.items.map((item) => item.solutionId));
    const listed = new Map(newItems.map((item) => [item.solutionId, item]));
    const changed = (now.work ? itemsOf(now.work) : []).filter((item) => {
      if (!requested.current.has(item.solutionId) || !wasListed.has(item.solutionId)) return false;
      return listed.get(item.solutionId)?.latest.id !== item.latest.id && !isSubmissionGraded(item.latest);
    });
    await Promise.all(
      changed.map(async ({ solutionId }) => {
        const detail = await getGraderQueueItem(solutionId).catch(() => null);
        if (detail?.success && requested.current.has(solutionId)) applyDetail(detail.data);
      })
    );
  };

  // What is on screen now, for a poll or a save to compare with what it started from
  const latestView = useRef({ list, isSettling, work, open, pollLive });
  useEffect(() => {
    latestView.current = { list, isSettling, work, open, pollLive };
  });

  const isPolling = live && !loading;
  useEffect(() => {
    if (!isPolling) return;
    // The list has only just loaded, so the first poll waits
    let isFirst = true;
    return pollWhileVisible(async () => {
      if (!isFirst) await latestView.current.pollLive();
      isFirst = false;
      return false;
    }, LIVE_POLL_MS);
  }, [isPolling, key]);
  useErrorSnackbar('grader-live', isPolling ? liveError : null);

  // ---------- Grading ----------

  const onSaveGrade = async (item: GraderQueueItemDto) => {
    const wasWaiting = !isSubmissionGraded(item.latest);
    const index = rows.findIndex((row) => row.solutionId === item.solutionId);
    // From the list of work to grade, the next submission takes this one's place
    const isFromQueue = view === 'needs-grading' && item.solutionId === open?.solutionId && index >= 0;
    const nextRow = isFromQueue ? (rows[index + 1] ?? rows[index - 1]) : undefined;
    hasGraded.current = true;
    if (isFromQueue) prefetchAfter(index, rows.length - 1);

    const isSaved = await grading.handleSaveGrade(item.latest.id);
    if (!isSaved) return;
    notifySuccess(`Grade saved for ${item.studentName}.`, { key: 'grade-submitted' });
    const now = latestView.current;
    const isStillOpen = now.open?.studentId === item.studentId && now.open.courseId === item.courseId;
    if (!wasWaiting || !isStillOpen || now.open?.solutionId !== open?.solutionId) return;
    if (nextRow) {
      openStudent({ courseId: nextRow.courseId, studentId: nextRow.studentId, solutionId: nextRow.solutionId });
      return;
    }
    // Otherwise on to the student's next step, with this one closed
    if (!now.work) return;
    const next = nextSteps(now.work, item.stepId);
    setExpanded((prev) => {
      const opened = new Set(prev);
      opened.delete(item.stepId);
      if (next.length > 0 && !opened.has(next[0])) next.forEach((id) => opened.add(id));
      return opened;
    });
    if (next.length > 0) setFocus({ stepId: next[0] });
  };

  const onOverrideGrade = async ({ solutionId, stepId: itemStepId, studentId }: GraderQueueItemDto, grade: number | null) => {
    hasGraded.current = true;
    const res = await overrideStepGrade(itemStepId, studentId, grade).catch(() => null);
    if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
    setOverrides((prev) => ({ ...prev, [solutionId]: grade }));
    return null;
  };

  const onOverrideAttempts = async (
    { solutionId, stepId: itemStepId, studentId }: GraderQueueItemDto,
    extraAttempts: number | null
  ) => {
    hasGraded.current = true;
    const res = await overrideStepAttempts(itemStepId, studentId, extraAttempts).catch(() => null);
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

  const onAssignmentFilterChange = (next: number | null) => {
    setAssignmentFilter(next);
    setStepFilter(null);
  };

  return {
    view,
    onViewChange: setView,
    filters: {
      search,
      onSearchChange: setSearch,
      courseFilter,
      onCourseFilterChange: (next) => {
        setCourseFilter(next);
        onAssignmentFilterChange(null);
      },
      assignmentFilter,
      onAssignmentFilterChange,
      stepFilter,
      onStepFilterChange: setStepFilter,
      stepOptions,
    },
    submissions: {
      live,
      onLiveChange: (next) => {
        setIsLiveOn(next);
        setLiveError(null);
      },
      sortBy,
      onSortByChange: (next) => setSorts((prev) => ({ ...prev, [state]: next })),
      rows,
      totals: shownTotals,
      loading,
      error: loading ? null : list.error,
      onRetry: () => setReloadToken((token) => token + 1),
      hasMore: nextCursor !== null,
      loadingMore,
      onLoadMore: () => void loadMore(),
      onOpen: openRow,
    },
    gradingTimelines: grading.gradingTimelines,
    students,
    onOpenStudent: openStudentRow,
    student: open && {
      work,
      error: shownStudent?.error ?? null,
      onRetry: () => setStudentReload((token) => token + 1),
      expandedStepIds: new Set(expanded),
      onToggleStep: (id) =>
        setExpanded((prev) => {
          const next = new Set(prev);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      focus,
      details: shownDetails,
      detailErrors,
      onLoadDetail: (solutionId) => void loadDetail(solutionId),
      position,
      onPrevious: step(-1),
      onNext: step(1),
      onClose: closeStudent,
      advancesOnSave: view === 'needs-grading' && rowIndex >= 0 && rows.length > 1,
      actions: {
        gradeDrafts: grading.gradeDrafts,
        savingSubIds: grading.savingSubIds,
        saveErrors: grading.saveErrors,
        gradingTimelines: grading.gradingTimelines,
        gradingClockOffsetMs: grading.gradingClockOffsetMs,
        regradingSubIds: grading.regradingSubIds,
        regradeErrors: grading.regradeErrors,
        onDraftChange: grading.handleDraftChange,
        onSaveGrade: (item) => void onSaveGrade(item),
        onRegrade: (subId) => void grading.handleRegrade(subId),
        onOverrideGrade,
        onOverrideAttempts,
      },
    },
  };
}
