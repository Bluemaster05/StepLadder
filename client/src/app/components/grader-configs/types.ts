import type {
  CapacityRecommendationDto,
  CheckConfirmationDto,
  CreateGraderConfigDto,
  GraderConfigResponseDto,
  GraderConfigUsageDto,
  GraderConfigUsageStepDto,
  GraderImageDto,
  GraderLimitsDto,
  HostResourcesDto,
  NetworkAccess,
  StepGraderState,
} from '@/lib/api/grader-configs.api';

export type {
  CapacityRecommendationDto,
  CheckConfirmationDto,
  GraderConfigResponseDto,
  GraderConfigUsageDto,
  GraderConfigUsageStepDto,
  GraderImageDto,
  GraderLimitsDto,
  HostResourcesDto,
  NetworkAccess,
  StepGraderState,
};
export type {
  GraderConfigBuildsDto,
  GraderImageBuildDto,
  GraderImageBuildSummaryDto,
  GraderImageBuildStatus,
  GraderImageKind,
} from '@/lib/api/grader-images.api';

export const NETWORK_OPTIONS: NetworkAccess[] = ['NONE', 'FULL'];

export const NETWORK_LABELS: Record<NetworkAccess, string> = {
  NONE: 'No network access',
  FULL: 'Full internet access',
};

/**
 * How a step's grader stands with the grader check. The server says null for a step with no
 * grader, and READY needs no notice.
 */
export const GRADER_STATE_LABELS: Record<StepGraderState, string> = {
  // COPY-AUDIT: claude-opus
  NOT_CHECKED: 'Needs conversion',
  // COPY-AUDIT: claude-opus
  WAITING: 'Submissions on hold',
  // COPY-AUDIT: claude-opus
  READY: 'Isolated',
};

/** What student code gets in isolated runs, for a config or run from before the settings existed. */
export const STUDENT_DEFAULTS = {
  shareSubmission: false,
  studentNetwork: 'NONE',
  studentMemoryMb: 512,
} as const;

/** The editable form of a config. Numbers stay strings while typing. */
export interface GraderConfigDraft {
  name: string;
  description: string;
  notes: string;
  image: string;
  networkAccess: NetworkAccess;
  timeoutSeconds: string;
  memoryMb: string;
  inputFilePath: string;
  outputFilePath: string;
  reportFilePath: string;
  studentDir: string;
  graderDir: string;
  textAnswerFileName: string;
  setupCommand: string;
  command: string;
  workingDir: string;
  unwrapSingleFolder: boolean;
  recordActivity: boolean;
  recordFileOpens: boolean;
  allowDocker: boolean;
  dockerImages: string;
  shareSubmission: boolean;
  /** Student code uses the grader's network; off means it has none. */
  studentUsesNetwork: boolean;
  studentMemoryMb: string;
}

export function draftFromConfig(config: GraderConfigResponseDto, name = config.name): GraderConfigDraft {
  return {
    name,
    description: config.description ?? '',
    notes: config.notes ?? '',
    image: config.image,
    networkAccess: config.networkAccess,
    timeoutSeconds: String(config.timeoutSeconds),
    memoryMb: String(config.memoryMb),
    inputFilePath: config.inputFilePath,
    outputFilePath: config.outputFilePath,
    reportFilePath: config.reportFilePath ?? '',
    studentDir: config.studentDir,
    graderDir: config.graderDir,
    textAnswerFileName: config.textAnswerFileName,
    setupCommand: config.setupCommand ?? '',
    command: config.command,
    workingDir: config.workingDir,
    unwrapSingleFolder: config.unwrapSingleFolder,
    recordActivity: config.recordActivity,
    recordFileOpens: config.recordFileOpens,
    allowDocker: config.allowDocker,
    dockerImages: config.dockerImages ?? '',
    shareSubmission: config.shareSubmission,
    studentUsesNetwork: config.studentNetwork === 'GRADER',
    studentMemoryMb: String(config.studentMemoryMb),
  };
}

/** A config's settings: everything but its name, description and notes. */
export type GraderSettingsBody = Omit<CreateGraderConfigDto, 'name' | 'description' | 'notes'>;

export function draftToSettings(draft: GraderConfigDraft): GraderSettingsBody {
  return {
    image: draft.image,
    networkAccess: draft.networkAccess,
    timeoutSeconds: Number(draft.timeoutSeconds),
    memoryMb: Number(draft.memoryMb),
    inputFilePath: draft.inputFilePath.trim(),
    outputFilePath: draft.outputFilePath.trim(),
    reportFilePath: draft.reportFilePath.trim() || null,
    studentDir: draft.studentDir.trim(),
    graderDir: draft.graderDir.trim(),
    textAnswerFileName: draft.textAnswerFileName.trim(),
    setupCommand: draft.setupCommand.trim() || null,
    command: draft.command.trim(),
    workingDir: draft.workingDir.trim() || '.',
    unwrapSingleFolder: draft.unwrapSingleFolder,
    recordActivity: draft.recordActivity,
    // Only takes effect with the activity log on; the server forces it off otherwise
    recordFileOpens: draft.recordActivity && draft.recordFileOpens,
    allowDocker: draft.allowDocker,
    dockerImages: draft.allowDocker ? draft.dockerImages.trim() || null : null,
    shareSubmission: draft.shareSubmission,
    studentNetwork: draft.studentUsesNetwork ? 'GRADER' : 'NONE',
    studentMemoryMb: Number(draft.studentMemoryMb),
  };
}

export function draftToBody(draft: GraderConfigDraft): CreateGraderConfigDto {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    notes: draft.notes.trim() || null,
    ...draftToSettings(draft),
  };
}

/** The sections of the grader config form, in tab order. */
export type GraderConfigTab = 'basics' | 'environment' | 'student' | 'setup' | 'files' | 'run';

export const GRADER_CONFIG_TABS: { id: GraderConfigTab; label: string }[] = [
  { id: 'basics', label: 'Name and notes' },
  { id: 'environment', label: 'Environment' },
  // COPY-AUDIT: claude-opus
  { id: 'student', label: 'Student code' },
  { id: 'setup', label: 'Setup' },
  { id: 'files', label: 'Paths' },
  { id: 'run', label: 'Execution' },
];

/** Something to fix before saving, and the tab it is on. */
export interface GraderConfigProblem {
  tab: GraderConfigTab;
  message: string;
}

/** Problems the form can catch before saving; the server checks paths in full. */
export function draftProblems(draft: GraderConfigDraft, limits: GraderLimitsDto | null): GraderConfigProblem[] {
  const problems: GraderConfigProblem[] = [];
  const add = (tab: GraderConfigTab, message: string) => problems.push({ tab, message });
  if (!draft.name.trim()) add('basics', 'Give the config a name.');
  const timeout = Number(draft.timeoutSeconds);
  const memory = Number(draft.memoryMb);
  if (!Number.isInteger(timeout) || timeout < 1) add('environment', 'Time limit must be a whole number of seconds.');
  if (!Number.isInteger(memory) || memory < 64) add('environment', 'Memory limit must be at least 64 MB.');
  if (limits && timeout > limits.maxGraderTimeoutSeconds) {
    add('environment', `Time limit can be at most ${limits.maxGraderTimeoutSeconds} seconds.`);
  }
  if (limits && memory > limits.maxGraderMemoryMb) {
    add('environment', `Memory limit can be at most ${limits.maxGraderMemoryMb} MB.`);
  }
  const studentMemory = Number(draft.studentMemoryMb);
  if (!Number.isInteger(studentMemory) || studentMemory < 64) {
    // COPY-AUDIT: claude-opus
    add('student', 'Student memory limit must be at least 64 MB.');
  }
  if (limits && studentMemory > limits.maxGraderMemoryMb) {
    // COPY-AUDIT: claude-opus
    add('student', `Student memory limit can be at most ${limits.maxGraderMemoryMb} MB.`);
  }
  if (!draft.command.trim()) add('run', 'Enter the command that starts the grader.');
  return problems;
}

/**
 * Why these settings can't be used in isolated runs, so they can't pass the grader check. They
 * can still be saved; the server says the same when a run starts.
 */
export function isolationProblems(
  draft: Pick<GraderConfigDraft, 'allowDocker' | 'memoryMb' | 'studentMemoryMb'>,
  limits: Pick<GraderLimitsDto, 'maxGraderMemoryMb'> | null
): string[] {
  const problems: string[] = [];
  if (draft.allowDocker) {
    // COPY-AUDIT: claude-opus
    problems.push("Isolated runs don't support Allow Docker yet.");
  }
  const total = Number(draft.memoryMb) + Number(draft.studentMemoryMb);
  if (limits && total > limits.maxGraderMemoryMb) {
    // COPY-AUDIT: claude-opus
    problems.push(
      `Isolated runs need ${total} MB for the grader and student code together, but the most allowed is ${limits.maxGraderMemoryMb} MB.`
    );
  }
  return problems;
}

export function summarizeConfig(config: Pick<GraderConfigResponseDto, 'image' | 'timeoutSeconds' | 'memoryMb' | 'networkAccess'>): string {
  return `${config.image} · ${config.timeoutSeconds}s · ${config.memoryMb} MB · ${
    config.networkAccess === 'NONE' ? 'no network' : 'internet access'
  }`;
}

/** Platform caps as typed into the admin form. */
export interface PlatformLimitsDraft {
  maxGraderTimeoutSeconds: string;
  maxGraderMemoryMb: string;
  maxUploadMb: string;
  maxBuildSeconds: string;
  maxBuildMemoryMb: string;
  maxImageMb: string;
  /** Whether teachers can open playground shells. */
  sandboxShellEnabled: boolean;
  /** Whether teachers' coding agents can use the playground with access tokens. */
  agentAccessEnabled: boolean;
  /** Playground shells open at once, platform-wide. */
  maxSandboxSessions: string;
  /** Student submissions graded at once by the worker process. */
  gradingConcurrency: string;
  /** Playground test runs graded at once by the sandbox process. */
  sandboxConcurrency: string;
  /** Per-container CPU cap, in vCPUs. */
  graderCpuLimit: string;
}

/** One choice in a step's grader config dropdown. */
export interface GraderConfigOption {
  id: number;
  label: string;
  isSystemDefault: boolean;
  image: string;
  timeoutSeconds: number;
  memoryMb: number;
  networkAccess: NetworkAccess;
}

export function toConfigOptions(configs: GraderConfigResponseDto[]): GraderConfigOption[] {
  return configs.map(({ id, name, isSystemDefault, image, timeoutSeconds, memoryMb, networkAccess }) => ({
    id,
    label: name,
    isSystemDefault,
    image,
    timeoutSeconds,
    memoryMb,
    networkAccess,
  }));
}
