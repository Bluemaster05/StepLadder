import { shortDate } from '@/app/components/dashboard/types';
import type { GraderQueueItemDto, GraderStudentWorkDto } from '@/lib/api/grader-queue.api';
import { formatStepNumber, type StepStatusDisplay } from '@/app/components/assignment/types';
import {
  formatQueuePosition,
  GRADING_STATUS_LABELS,
  gradingStatusLabel,
  isAutogradeActive,
  type GradingTimeline,
} from '@/app/components/grading-status';
import { isSubmissionGraded, timelineFromLatest, type GraderSortOption } from './types';

export interface GraderQueueGroup {
  key: string;
  label: string | null;
  /** The first row's place in the whole list */
  start: number;
  items: GraderQueueItemDto[];
}

interface StepName {
  order: number;
  title?: string | null;
}

export function formatSubmittedDate(dateStr?: string | null): string {
  if (!dateStr) return 'Submitted';
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  return shortDate(new Date(dateStr));
}

/** How long something has waited: "5m", "3h" or "12d". */
export function formatWaiting(dateStr: string, nowMs: number): string {
  const minutes = Math.max(1, Math.floor((nowMs - new Date(dateStr).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (24 * 60))}d`;
}

export function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function stepLabel({ order, title }: StepName): string {
  const isOnlyNumber = title === `Step ${order}`;
  return `Step ${formatStepNumber(order)}${title && !isOnlyNumber ? ` · ${title}` : ''}`;
}

export function rowStep(row: { stepOrder: number; stepTitle: string | null }): StepName {
  return { order: row.stepOrder, title: row.stepTitle };
}

export function isScoredAutomatically(row: GraderQueueItemDto): boolean {
  return row.gradingType === 'AUTOGRADE' || row.gradingType === 'NONE';
}

export function graderItemStatus(
  row: GraderQueueItemDto,
  liveTimeline?: GradingTimeline
): StepStatusDisplay {
  const { latest } = row;
  if (isSubmissionGraded(latest)) {
    return { label: `${row.gradeOverride ?? latest.grade}/${row.stepPoints}`, variant: 'done' };
  }
  const timeline = liveTimeline ?? timelineFromLatest(latest);
  if (timeline.status === 'ERROR') {
    return { label: GRADING_STATUS_LABELS.ERROR, variant: 'error' };
  }
  if (isAutogradeActive(timeline.status)) {
    return {
      label: formatQueuePosition(timeline.queuePosition) ?? gradingStatusLabel(timeline, Date.now()),
      variant: 'active',
    };
  }
  return { label: 'Needs grading', variant: 'plain' };
}

/** Everything the student has handed in, in the order of the steps. */
export function itemsOf(work: GraderStudentWorkDto): GraderQueueItemDto[] {
  return work.assignments.flatMap(({ steps }) => steps.flatMap(({ item }) => item ?? []));
}

/** The same work with each step's row replaced by `update`. */
export function withItems(
  work: GraderStudentWorkDto,
  update: (item: GraderQueueItemDto) => GraderQueueItemDto
): GraderStudentWorkDto {
  return {
    ...work,
    assignments: work.assignments.map((assignment) => ({
      ...assignment,
      steps: assignment.steps.map((step) => (step.item ? { ...step, item: update(step.item) } : step)),
    })),
  };
}

/** Work a person has to act on. What the autograder is still running grades itself. */
function needsPerson({ latest }: GraderQueueItemDto): boolean {
  return !isSubmissionGraded(latest) && !isAutogradeActive(latest.status);
}

/** The steps to open on arriving at a student: the one asked for, or an assignment's work to grade. */
export function initialSteps(work: GraderStudentWorkDto, solutionId: number | null): number[] {
  const items = itemsOf(work);
  const asked = items.find((item) => item.solutionId === solutionId);
  if (asked) return [asked.stepId];
  const waiting = items.filter(needsPerson);
  return waiting.filter((item) => item.assignmentId === waiting[0].assignmentId).map((item) => item.stepId);
}

/** The steps to grade after this one, with the next first; only those of one assignment. */
export function nextSteps(work: GraderStudentWorkDto, stepId: number): number[] {
  const items = itemsOf(work);
  const place = items.findIndex((item) => item.stepId === stepId);
  const waiting = [...items.slice(place + 1), ...items.slice(0, Math.max(place, 0))].filter(needsPerson);
  return waiting.filter((item) => item.assignmentId === waiting[0].assignmentId).map((item) => item.stepId);
}

/**
 * Splits rows into the headed groups of a sort. The server sorts them, so rows of a group are
 * next to each other and a longer list only ever adds to the end.
 */
export function buildQueueGroups(
  rows: GraderQueueItemDto[],
  sortBy: GraderSortOption,
  /** Names a row's assignment; null when every row is from one assignment */
  assignmentOf: ((row: GraderQueueItemDto) => string) | null
): GraderQueueGroup[] {
  if (sortBy === 'recent' || sortBy === 'waiting') {
    return [{ key: 'all', label: null, start: 0, items: rows }];
  }
  const groups: GraderQueueGroup[] = [];
  rows.forEach((row, index) => {
    const isStepGroup = sortBy === 'step';
    const key = isStepGroup ? `step-${row.stepId}` : `assignment-${row.assignmentId}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.items.push(row);
      return;
    }
    const step = stepLabel(rowStep(row));
    const label = !isStepGroup
      ? (assignmentOf?.(row) ?? row.assignmentTitle)
      : assignmentOf
        ? `${assignmentOf(row)} · ${step}`
        : step;
    groups.push({ key, label, start: index, items: [row] });
  });
  return groups;
}
