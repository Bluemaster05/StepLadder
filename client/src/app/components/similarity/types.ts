import type {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityFlagSource,
  SimilarityFlagStatus,
  SimilarityGroupDto,
  SimilarityMatchType,
  SimilarityMemberDto,
  SimilarityStepSummaryDto,
  SimilarityStudentDto,
  SolutionSimilarityDto,
} from '@/lib/api/similarity.api';

export type {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityFlagSource,
  SimilarityFlagStatus,
  SimilarityGroupDto,
  SimilarityMatchType,
  SimilarityMemberDto,
  SimilarityStepSummaryDto,
  SimilarityStudentDto,
  SolutionSimilarityDto,
};

/** The server's defaults, shown until a teacher picks their own (see limits.ts on the server). */
export const DEFAULT_BOILERPLATE_PERCENT = 30;
export const DEFAULT_THRESHOLD_PERCENT = 70;
export const BOILERPLATE_RANGE = { min: 5, max: 100 };
export const THRESHOLD_RANGE = { min: 30, max: 100 };
export const MAX_FLAG_NOTE_LENGTH = 2000;

/** Two attempts to look at next to each other. */
export interface SubmissionPair {
  submissionAId: number;
  submissionBId: number;
}

/** What the similarity page can narrow its list to. */
export interface SimilarityFilters {
  status: SimilarityFlagStatus;
  stepId: number | null;
  source: SimilarityFlagSource | null;
  search: string;
}

/** Names one group: groups are only unique within their step and status. */
export function groupId(group: Pick<SimilarityGroupDto, 'stepId' | 'status' | 'groupKey'>): string {
  return `${group.stepId}:${group.status}:${group.groupKey}`;
}

// COPY-AUDIT: claude-opus
export const MATCH_LABELS: Record<SimilarityMatchType, string> = {
  EXACT_MATCH: 'Identical',
  IDENTICAL_FILE: 'Identical file',
  CODE_SIMILARITY: 'Similar code',
  TEXT_SIMILARITY: 'Similar text',
  MANUAL: 'Flagged by staff',
};

/** One file side by side with its match, as rows to draw. */
export type CodeRow =
  | { kind: 'line'; number: number; text: string; block: number | null; isCommon: boolean }
  /** Lines that say nothing about these two, folded until opened */
  | { kind: 'gap'; start: number; end: number };

/** Shorter stretches are always shown */
const MIN_GAP = 12;
/** Lines kept around a match, to see where it is */
const CONTEXT = 4;

/**
 * The rows of a file. Long stretches without a match, or shared by much of the class, are
 * folded unless they are in `openGaps`.
 */
export function codeRows(
  side: SimilarityFileComparisonDto['a'],
  openGaps: ReadonlySet<number>
): CodeRow[] {
  const lines = side.text.split('\n');
  const marks: ({ block: number; isCommon: boolean } | undefined)[] = [];
  for (const range of side.ranges) {
    for (let line = range.start; line <= range.end; line++) {
      marks[line] = { block: range.block, isCommon: range.isCommon };
    }
  }
  const rows: CodeRow[] = [];
  const push = (number: number) => {
    const mark = marks[number];
    rows.push({
      kind: 'line',
      number,
      text: lines[number - 1].replace(/\r$/, ''),
      block: mark?.block ?? null,
      isCommon: mark?.isCommon ?? false,
    });
  };
  const isMatch = (line: number) => marks[line] !== undefined && !marks[line].isCommon;
  let number = 1;
  while (number <= lines.length) {
    if (isMatch(number)) {
      push(number++);
      continue;
    }
    let end = number;
    while (end < lines.length && !isMatch(end + 1)) end++;
    // At the ends of the file there is a match on one side only
    const from = number === 1 ? 1 : number + CONTEXT;
    const to = end === lines.length ? end : end - CONTEXT;
    const isFolded = to - from + 1 >= MIN_GAP && !openGaps.has(from);
    for (; number <= end; number++) {
      if (isFolded && number === from) {
        rows.push({ kind: 'gap', start: from, end: to });
        number = to;
      } else {
        push(number);
      }
    }
  }
  return rows;
}
