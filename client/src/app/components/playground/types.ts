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
import { formatDuration, formatQueuePosition } from '@/app/components/grading-status/types';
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

/** The lab page's tabs. */
export type LabViewTab = 'config' | 'shell' | 'runner' | 'agent';

export const LAB_VIEW_TABS: { key: LabViewTab; label: string }[] = [
  { key: 'config', label: 'Config' },
  { key: 'shell', label: 'Shell' },
  { key: 'runner', label: 'Runner' },
  { key: 'agent', label: 'Agent' },
];

export function isLabViewTab(value: string | null | undefined): value is LabViewTab {
  return LAB_VIEW_TABS.some((tab) => tab.key === value);
}

/** A lab page tab; the runner can open on one run. */
export function labTabHref(labId: number, tab: LabViewTab, runId?: number | null): string {
  const params = new URLSearchParams({ tab });
  if (runId != null) params.set('run', String(runId));
  return `${PLAYGROUND_PATH}/${labId}?${params}`;
}

/** A run opens in the lab's Runner tab. */
export function labRunHref(labId: number, runId: number): string {
  return labTabHref(labId, 'runner', runId);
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
      allowDocker: s.allowDocker,
      dockerImages: s.dockerImages ?? '',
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
  if (run.status === 'QUEUED') {
    // Reached the front once already, and waits for its image rather than its turn
    if (run.phase === 'SETUP') return 'Building image...';
    return formatQueuePosition(run.queuePosition) ?? 'Waiting...';
  }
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

// ---- Shell steps ----

export type SandboxStage = SandboxSessionDto['stage'];

export interface ShellStep {
  stage: SandboxStage;
  label: string;
  /** What the shell shows at this step. */
  hint: string;
}

export const SHELL_STEPS: ShellStep[] = [
  {
    stage: 'SETUP',
    label: 'After setup',
    hint: 'A fresh container from the setup image: what the setup command installed. Opens in /.',
  },
  {
    stage: 'BUILD',
    label: 'After build',
    hint: 'A fresh container from the build image: your grader zip unpacked and built, in /opt/stepladder/grader.',
  },
  {
    stage: 'WORKSPACE',
    label: 'Workspace laid out',
    hint: 'The sample and grader in /workspace, just before the grader runs.',
  },
  {
    stage: 'RUN',
    label: 'After run',
    hint: 'The grader has run in the workspace. Running it again runs it on the workspace as it is.',
  },
];

/** Whether the session's settings have this step at all. */
export function shellStepAvailable(
  session: Pick<SandboxSessionDto, 'hasSetupStep' | 'hasBuildStep'>,
  stage: SandboxStage
): boolean {
  if (stage === 'SETUP') return session.hasSetupStep;
  if (stage === 'BUILD') return session.hasBuildStep;
  return true;
}

// ---- Comparing the settings a run or shell used with the lab's current ones ----

export type GraderSettingsSnapshot = NonNullable<LabRunDetailDto['configSnapshot']>;

interface SettingRow {
  label: string;
  value: (s: GraderSettingsSnapshot) => string;
}

const capped = (value: number, requested: number, unit: string) =>
  requested > value ? `${value}${unit} (asked for ${requested}${unit})` : `${value}${unit}`;

/** Every setting that changes how a run goes, in the order the config form shows them. */
const SETTING_ROWS: SettingRow[] = [
  { label: 'Image', value: (s) => s.image },
  { label: 'Network', value: (s) => (s.networkAccess === 'NONE' ? 'No network access' : 'Full internet access') },
  { label: 'Time limit', value: (s) => capped(s.timeoutSeconds, s.requestedTimeoutSeconds, 's') },
  { label: 'Memory limit', value: (s) => capped(s.memoryMb, s.requestedMemoryMb, ' MB') },
  { label: 'Setup command', value: (s) => s.setupCommand ?? '' },
  { label: 'Build command', value: (s) => s.buildCommand ?? '' },
  { label: 'Command', value: (s) => s.command },
  { label: 'Working directory', value: (s) => s.workingDir },
  { label: 'Grader folder', value: (s) => s.graderDir },
  { label: 'Student folder', value: (s) => s.studentDir },
  { label: 'Text answer file', value: (s) => s.textAnswerFileName },
  { label: 'Input file', value: (s) => s.inputFilePath },
  { label: 'Output file', value: (s) => s.outputFilePath },
  { label: 'Report file', value: (s) => s.reportFilePath ?? '' },
  { label: 'Unwrap a single folder', value: (s) => (s.unwrapSingleFolder ? 'Yes' : 'No') },
  { label: 'Record activity', value: (s) => (s.recordActivity ? (s.recordFileOpens ? 'Yes, with file opens' : 'Yes') : 'No') },
  { label: 'Docker', value: (s) => (s.allowDocker ? 'Allowed' : 'No') },
  { label: 'Docker images', value: (s) => s.dockerImages ?? '' },
];

export interface SettingsComparisonRow {
  label: string;
  used: string;
  current: string;
  changed: boolean;
}

export interface SettingsComparison {
  rows: SettingsComparisonRow[];
  /** Something differs, so the run or shell isn't on the current settings. */
  changed: boolean;
}

/**
 * The settings a run or shell used next to the lab's current ones, every row, changed ones
 * marked. Grader zips are compared by upload: a new upload counts as a change.
 */
export function compareSettings(
  used: GraderSettingsSnapshot | null,
  usedGrader: string | null,
  current: GraderSettingsSnapshot | null,
  currentGrader: string | null
): SettingsComparison | null {
  if (!used || !current) return null;
  const rows: SettingsComparisonRow[] = SETTING_ROWS.map((row) => {
    const a = row.value(used);
    const b = row.value(current);
    return { label: row.label, used: a, current: b, changed: a !== b };
  });
  rows.push({
    label: 'Grader zip',
    used: usedGrader === currentGrader ? 'Current upload' : 'An earlier upload',
    current: 'Current upload',
    changed: usedGrader !== currentGrader,
  });
  return { rows, changed: rows.some((r) => r.changed) };
}
