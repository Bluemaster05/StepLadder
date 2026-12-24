import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { formatStepNumber, type StepStatusDisplay } from '@/app/components/assignment/types';
import {
  formatQueuePosition,
  GRADING_STATUS_LABELS,
  isAutogradeActive,
  type GradingTimeline,
} from '@/app/components/grading-status';
import { isSubmissionGraded, timelineFromSubmission, type StepSubmissionItem } from './types';

export type GraderSortOption = 'recent' | 'step' | 'assignment';

export interface GraderQueueGroup {
  key: string;
  label: string | null;
  items: StepSubmissionItem[];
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
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function stepTitleOf(step: StepResponseDto): string {
  return (step as { title?: string }).title ?? '';
}

export function stepLabel(step: StepResponseDto): string {
  const title = stepTitleOf(step);
  const isOnlyNumber = title === `Step ${step.order}`;
  return `Step ${formatStepNumber(step.order)}${title && !isOnlyNumber ? ` · ${title}` : ''}`;
}

/** Oldest first, so an attempt's position is its number. */
export function attemptsInOrder(item: StepSubmissionItem): SubmissionResponseDto[] {
  return [...item.allSubmissions].reverse();
}

export function isScoredAutomatically(step: StepResponseDto): boolean {
  return step.gradingType?.type === 'AUTOGRADE' || step.gradingType?.type === 'NONE';
}

export function graderItemStatus(
  item: StepSubmissionItem,
  liveTimeline?: GradingTimeline
): StepStatusDisplay {
  const latest = item.latestSubmission;
  if (isSubmissionGraded(latest)) {
    return { label: `${latest.grade}/${item.step.points ?? 0}`, variant: 'done' };
  }
  const timeline = liveTimeline ?? timelineFromSubmission(latest);
  if (timeline.status === 'ERROR') {
    return { label: GRADING_STATUS_LABELS.ERROR, variant: 'error' };
  }
  if (isAutogradeActive(timeline.status)) {
    return {
      label: formatQueuePosition(timeline.queuePosition) ?? GRADING_STATUS_LABELS[timeline.status],
      variant: 'active',
    };
  }
  return { label: 'Needs grading', variant: 'plain' };
}

function compareRecent(a: StepSubmissionItem, b: StepSubmissionItem): number {
  const timeA = new Date(a.latestSubmission.createdAt).getTime();
  const timeB = new Date(b.latestSubmission.createdAt).getTime();
  return timeB - timeA || b.latestSubmission.id - a.latestSubmission.id;
}

export function buildQueueGroups(
  items: StepSubmissionItem[],
  sortBy: GraderSortOption,
  assignments?: { id: number; title: string }[]
): GraderQueueGroup[] {
  if (sortBy === 'recent') {
    return [{ key: 'all', label: null, items: [...items].sort(compareRecent) }];
  }

  const assignmentOrder = new Map(assignments?.map((a, index) => [a.id, index]));
  const orderOf = (item: StepSubmissionItem) =>
    assignmentOrder.get(item.assignmentId ?? 0) ?? Number.MAX_SAFE_INTEGER;

  const sorted = [...items].sort((a, b) => {
    const byAssignment = orderOf(a) - orderOf(b);
    if (byAssignment !== 0) return byAssignment;
    if (sortBy === 'assignment') return compareRecent(a, b);
    return a.step.order - b.step.order || a.studentName.localeCompare(b.studentName);
  });

  const groups = new Map<string, GraderQueueGroup>();
  sorted.forEach((item) => {
    const isStepGroup = sortBy === 'step';
    const key = isStepGroup ? `step-${item.stepId}` : `assignment-${item.assignmentId ?? 0}`;
    const assignmentTitle = item.assignmentTitle ?? 'Assignment';
    const label = !isStepGroup
      ? assignmentTitle
      : assignments
        ? `${assignmentTitle} · ${stepLabel(item.step)}`
        : stepLabel(item.step);
    const group = groups.get(key);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(key, { key, label, items: [item] });
    }
  });
  return [...groups.values()];
}
