import type {
  LabDto,
  LabRunDetailDto,
  LabRunSummaryDto,
  LabSampleDto,
  LabSampleKind,
  LabSettingsResponseDto,
  LabSummaryDto,
  UpdateLabDto,
  LabCheckpointDto,
  CheckpointChangeDto,
  CheckpointEntryDto,
  CheckpointFileDiffDto,
  CheckpointFileDto,
} from '@/lib/api/labs.api';
import {
  GRADER_CONFIG_TABS,
  draftProblems,
  draftToSettings,
  type GraderConfigDraft,
  type GraderConfigProblem,
  type GraderLimitsDto,
} from '@/app/components/grader-configs/types';
import { formatDuration } from '@/app/components/grading-status/types';
import type {
  SandboxSessionDto,
  SandboxSessionEndReason,
  ShellConnection,
  ShellConnectionState,
} from '@/lib/api/sandbox-sessions.api';

export type {
  LabCheckpointDto,
  CheckpointChangeDto,
  CheckpointEntryDto,
  CheckpointFileDiffDto,
  CheckpointFileDto,
  LabDto,
  LabRunDetailDto,
  LabRunSummaryDto,
  LabSampleDto,
  LabSampleKind,
  LabSettingsResponseDto,
  LabSummaryDto,
};

export const PLAYGROUND_PATH = '/teacher/playground';

export function labHref(labId: number): string {
  return `${PLAYGROUND_PATH}/${labId}`;
}

export function labRunHref(labId: number, runId: number): string {
  return `${PLAYGROUND_PATH}/${labId}/runs/${runId}`;
}

/** The lab's editable fields. The config draft's name is the lab's name. */
export interface LabDraft {
  config: GraderConfigDraft;
  buildCommand: string;
  totalPoints: string;
}

export function labToDraft(lab: LabDto): LabDraft {
  const s = lab.settings;
  return {
    config: {
      name: lab.name,
      description: '',
      notes: '',
      image: s.image,
      networkAccess: s.networkAccess,
      timeoutSeconds: String(s.timeoutSeconds),
      memoryMb: String(s.memoryMb),
      inputFilePath: s.inputFilePath,
      outputFilePath: s.outputFilePath,
      reportFilePath: s.reportFilePath ?? '',
      studentDir: s.studentDir,
      graderDir: s.graderDir,
      textAnswerFileName: s.textAnswerFileName,
      setupCommand: s.setupCommand ?? '',
      command: s.command,
      workingDir: s.workingDir,
      unwrapSingleFolder: s.unwrapSingleFolder,
      recordActivity: s.recordActivity,
      recordFileOpens: s.recordFileOpens,
    },
    buildCommand: lab.buildCommand ?? '',
    totalPoints: String(lab.totalPoints),
  };
}

export function draftToLabUpdate(draft: LabDraft): UpdateLabDto {
  return {
    name: draft.config.name.trim(),
    settings: draftToSettings(draft.config),
    buildCommand: draft.buildCommand.trim() || null,
    totalPoints: Number(draft.totalPoints),
  };
}

/** The config tabs a lab shows; its name and points sit above them instead of "Name and notes". */
export const LAB_TABS = GRADER_CONFIG_TABS.filter((tab) => tab.id !== 'basics');

/** Problems to fix before the lab can be saved or run. */
export function labDraftProblems(draft: LabDraft, limits: GraderLimitsDto | null): GraderConfigProblem[] {
  const problems = draftProblems(draft.config, limits).filter((p) => p.tab !== 'basics');
  const points = Number(draft.totalPoints);
  if (!Number.isInteger(points) || points < 0) {
    problems.push({ tab: 'environment', message: 'Points must be a whole number, 0 or more.' });
  }
  return problems;
}

export function labNameProblem(draft: LabDraft): string | null {
  return draft.config.name.trim() ? null : 'Give the lab a name.';
}

export const SAMPLE_KIND_LABELS: Record<LabSampleKind, string> = {
  ZIP: 'Zip',
  FILE: 'File',
  TEXT: 'Text',
};

export const SAMPLE_KIND_HINTS: Record<LabSampleKind, string> = {
  ZIP: 'A zip of code, unpacked into the student folder.',
  FILE: 'One file, placed in the student folder as uploaded.',
  TEXT: "A text answer, written to the config's text answer file.",
};

export function isLabRunActive(run: Pick<LabRunSummaryDto, 'status'> | null | undefined): boolean {
  return run?.status === 'QUEUED' || run?.status === 'RUNNING';
}

/** What a run is doing right now, in a few words. */
export function labRunActivityLabel(run: LabRunSummaryDto): string {
  if (run.status === 'QUEUED') return run.phase === 'SETUP' ? 'Building image...' : 'Waiting...';
  if (run.status === 'RUNNING') {
    if (run.phase === 'SETUP') return 'Building image...';
    if (run.phase === 'PREPARE') return 'Preparing...';
    return 'Running...';
  }
  return '';
}

/** "8 / 10" or "8", with the duration when it finished. */
export function labRunResultLabel(run: LabRunSummaryDto, totalPoints: number): string {
  if (run.status === 'ERROR') return run.errorReason ?? 'Failed';
  if (run.status !== 'GRADED') return labRunActivityLabel(run);
  const score = run.score === null ? '–' : `${formatScore(run.score)} / ${totalPoints}`;
  return run.durationMs === null ? score : `${score} · ${formatDuration(run.durationMs)}`;
}

export function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(2);
}

/** Whether a graded run's score matches what the teacher expected. */
export function scoreMatchesExpected(run: LabRunSummaryDto | null, expected: number | null): boolean | null {
  if (expected === null || !run || run.status !== 'GRADED' || run.score === null) return null;
  return Math.abs(run.score - expected) < 1e-9;
}

/** What the workspace browser shows: one checkpoint, or the changes between them. */
export type CheckpointView = 'before' | 'after' | 'changes';

// ---- Playground shells ----

export type {
  SandboxSessionDto,
  SandboxSessionEndReason,
  ShellConnection,
  ShellConnectionState,
} from '@/lib/api/sandbox-sessions.api';

/** At most this many terminals per shell session (the sandbox refuses more). */
export const MAX_SHELL_TERMINALS = 3;

/** One terminal tab in the shell panel. */
export interface ShellTerminalTab {
  key: number;
  label: string;
  connection: ShellConnection;
  state: ShellConnectionState;
  /** Why it closed, when it wasn't the teacher closing it. */
  message: string | null;
}

const END_REASONS: Record<SandboxSessionEndReason, string> = {
  USER: 'The shell was ended.',
  IDLE: 'The shell ended after being idle too long.',
  MAX_AGE: 'The shell reached its time limit and ended.',
  CONTAINER_STOPPED:
    'The container stopped (the grader may have run past its time limit), so the shell ended.',
  ERROR: "The shell couldn't start.",
  SERVER_RESTART: 'The playground restarted, so the shell ended.',
};

/** Why a session ended, for the teacher. */
export function sessionEndMessage(session: Pick<SandboxSessionDto, 'endReason' | 'error'>): string {
  const reason = session.endReason ? END_REASONS[session.endReason] : 'The shell ended.';
  return session.error ? `${reason} ${session.error}` : reason;
}

/** Whole minutes left before a session's hard limit, never below zero. */
export function sessionMinutesLeft(
  session: Pick<SandboxSessionDto, 'startedAt' | 'maxMinutes'>,
  now: number
): number {
  const ends = new Date(session.startedAt).getTime() + session.maxMinutes * 60_000;
  return Math.max(0, Math.ceil((ends - now) / 60_000));
}

/** A run's output so far, while it runs. */
export interface LiveRunOutput {
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}
