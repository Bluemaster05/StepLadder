import * as path from 'path';
import { strToU8, zipSync, type Zippable } from 'fflate';
import type { LabRunDetailDto } from '../labs/dto/lab.dto';
import type { GraderConfigSnapshotDto } from '../grading-runs/dto/grading-run.dto';
import { DEFAULT_ISOLATION_SETTINGS } from '../grader-configs/graderConfigDefaults';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';

/**
 * Pure helpers that shape playground data for coding agents: short summaries first (an
 * agent's context is precious), with full text a page at a time on request.
 */

/** How much of each output a run summary shows: the end, where errors are. */
export const SUMMARY_TAIL_CHARS = 4000;
export const FEEDBACK_CHARS = 4000;
export const DEFAULT_PAGE_CHARS = 20_000;
export const MAX_PAGE_CHARS = 100_000;

export function isRunActive(status: GradingStatusEnum): boolean {
  return (
    status === GradingStatusEnum.QUEUED || status === GradingStatusEnum.RUNNING
  );
}

/** The last `max` characters, saying how much came before. */
export function tail(text: string | null, max: number): string | null {
  if (text === null) return null;
  if (text.length <= max) return text;
  return `[… ${text.length - max} earlier characters; read them with get_run_output]\n${text.slice(-max)}`;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  apos: "'",
  nbsp: ' ',
};

// Far more than an agent is sent, and little enough that no pattern below takes long
const MAX_HTML_CHARS = 256 * 1024;

/** Feedback HTML as plain text: what a student would read, without the markup. */
export function htmlToText(html: string): string {
  return html
    .slice(-MAX_HTML_CHARS)
    .replace(/<(script|style)[^<>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|pre)>/gi, '\n')
    .replace(/<li[^<>]*>/gi, '- ')
    .replace(/<[^<>]+>/g, '')
    .replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name] ?? match)
    .replace(/(?<![ \t])[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface RunSummary {
  runId: number;
  sampleId: number;
  sampleName: string;
  status: GradingStatusEnum;
  /** The student's code ran in a container of its own. */
  isolated: boolean;
  phase: string | null;
  score: number | null;
  expectedScore: number | null;
  totalPoints: number;
  /** null when there's nothing to compare (no expected score, or no score yet). */
  matchesExpected: boolean | null;
  errorReason: string | null;
  errorDetail: string | null;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number | null;
  feedback: string | null;
  stdoutTail: string | null;
  stderrTail: string | null;
  reportTail: string | null;
  hasCheckpoints: boolean;
  /** Ran with the lab's current grader zip and settings; null when it can't be told. */
  usedCurrentSettings: boolean | null;
}

/** The settings that change how a run grades (not the config's name or id). */
const GRADING_KEYS = [
  'image',
  'networkAccess',
  'timeoutSeconds',
  'memoryMb',
  'inputFilePath',
  'outputFilePath',
  'reportFilePath',
  'studentDir',
  'graderDir',
  'textAnswerFileName',
  'command',
  'workingDir',
  'unwrapSingleFolder',
  'recordActivity',
  'recordFileOpens',
  'allowDocker',
  'dockerImages',
  'shareSubmission',
  'studentNetwork',
  'studentMemoryMb',
  'setupCommand',
  'buildCommand',
] as const satisfies readonly (keyof GraderConfigSnapshotDto)[];

/** Whether two config snapshots grade the same way. */
export function sameGradingSettings(
  a: GraderConfigSnapshotDto,
  b: GraderConfigSnapshotDto,
): boolean {
  // Older snapshots have no setup or build command, and no isolation settings: the same as
  // none, and as the defaults
  const defaults: Partial<GraderConfigSnapshotDto> = DEFAULT_ISOLATION_SETTINGS;
  const valueOf = (
    config: GraderConfigSnapshotDto,
    key: (typeof GRADING_KEYS)[number],
  ) => config[key] ?? defaults[key] ?? null;
  return GRADING_KEYS.every((key) => valueOf(a, key) === valueOf(b, key));
}

/** What a lab grades with now, to tell whether a run is out of date. */
export interface CurrentLabSettings {
  graderFileName: string | null;
  config: GraderConfigSnapshotDto | null;
}

export function summarizeRun(
  run: LabRunDetailDto,
  expectedScore: number | null,
  totalPoints: number,
  current: CurrentLabSettings,
): RunSummary {
  const done = !isRunActive(run.status);
  return {
    runId: run.id,
    sampleId: run.sampleId,
    sampleName: run.sampleName,
    status: run.status,
    isolated: run.isolated,
    phase: run.phase,
    score: run.score,
    expectedScore,
    totalPoints,
    matchesExpected:
      done && expectedScore !== null && run.score !== null
        ? Math.abs(run.score - expectedScore) < 1e-9
        : done && expectedScore !== null && run.score === null
          ? false
          : null,
    errorReason: run.errorReason,
    errorDetail: tail(run.errorDetail, 2000),
    exitCode: run.exitCode,
    timedOut: run.timedOut,
    durationMs: run.durationMs,
    feedback: run.feedbackHtml
      ? tail(htmlToText(run.feedbackHtml), FEEDBACK_CHARS)
      : null,
    stdoutTail: tail(run.stdout, SUMMARY_TAIL_CHARS),
    stderrTail: tail(run.stderr, SUMMARY_TAIL_CHARS),
    reportTail: tail(run.report, SUMMARY_TAIL_CHARS),
    hasCheckpoints: run.checkpoints.length > 0,
    usedCurrentSettings:
      run.graderFileName &&
      current.graderFileName &&
      run.configSnapshot &&
      current.config
        ? run.graderFileName === current.graderFileName &&
          sameGradingSettings(run.configSnapshot, current.config)
        : null,
  };
}

/** One page of a long text. */
export function pageOf(
  text: string | null,
  offset: number,
  limit: number,
): {
  text: string;
  offset: number;
  length: number;
  totalLength: number;
  nextOffset: number | null;
} {
  const all = text ?? '';
  const start = Math.min(Math.max(0, Math.floor(offset)), all.length);
  const size = Math.min(Math.max(1, Math.floor(limit)), MAX_PAGE_CHARS);
  const page = all.slice(start, start + size);
  const end = start + page.length;
  return {
    text: page,
    offset: start,
    length: page.length,
    totalLength: all.length,
    nextOffset: end < all.length ? end : null,
  };
}

export interface GraderFileInput {
  path: string;
  content: string;
  /** content is base64 (a small binary file) rather than text. */
  base64?: boolean;
}

export const MAX_PUSHED_FILES = 200;
export const MAX_PUSHED_BYTES = 1024 * 1024;

/** A file path inside a grader zip, cleaned up, or why it isn't allowed. */
export function cleanZipPath(raw: string): string | { error: string } {
  const slashed = raw.replace(/\\/g, '/').trim();
  if (!slashed) return { error: 'A file has an empty path' };
  if (slashed.startsWith('/') || /^[a-zA-Z]:/.test(slashed)) {
    return { error: `${raw}: use a path relative to the grader folder` };
  }
  const normal = path.posix.normalize(slashed);
  if (normal === '..' || normal.startsWith('../') || normal === '.') {
    return { error: `${raw}: the path leaves the grader folder` };
  }
  return normal.replace(/\/+$/, '');
}

/** Zip the files an agent sent, or say what's wrong with them. */
export function zipGraderFiles(
  files: GraderFileInput[],
): { zip: Uint8Array } | { error: string } {
  if (files.length === 0) return { error: 'Send at least one file' };
  if (files.length > MAX_PUSHED_FILES) {
    return {
      error: `At most ${MAX_PUSHED_FILES} files; use create_upload_link for a bigger grader`,
    };
  }
  const tree: Zippable = {};
  const seen = new Set<string>();
  let total = 0;
  for (const file of files) {
    const cleaned = cleanZipPath(file.path);
    if (typeof cleaned !== 'string') return cleaned;
    if (seen.has(cleaned)) return { error: `${cleaned} is listed twice` };
    seen.add(cleaned);
    const bytes = file.base64
      ? new Uint8Array(Buffer.from(file.content, 'base64'))
      : strToU8(file.content);
    total += bytes.length;
    if (total > MAX_PUSHED_BYTES) {
      return {
        error: `The files come to more than ${MAX_PUSHED_BYTES / 1024} KB; zip them and use create_upload_link instead`,
      };
    }
    tree[cleaned] = bytes;
  }
  return { zip: zipSync(tree, { level: 6 }) };
}
