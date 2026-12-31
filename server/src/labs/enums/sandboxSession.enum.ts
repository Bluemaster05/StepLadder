export enum SandboxSessionStatusEnum {
  /** Its image is being found or built and its workspace laid out. */
  STARTING = 'STARTING',
  /** The container is up; terminals can attach. */
  READY = 'READY',
  /** Moving to another step: the container or workspace is being replaced. */
  CHANGING = 'CHANGING',
  ENDED = 'ENDED',
}

export enum SandboxSessionEndReasonEnum {
  /** The teacher ended it, or opened another one. */
  USER = 'USER',
  /** No input or actions for too long. */
  IDLE = 'IDLE',
  /** Open for the longest a session may last. */
  MAX_AGE = 'MAX_AGE',
  /** The container stopped (e.g. the grader ran out of time and it was killed). */
  CONTAINER_STOPPED = 'CONTAINER_STOPPED',
  /** It couldn't start. */
  ERROR = 'ERROR',
  /** The sandbox process restarted and lost it. */
  SERVER_RESTART = 'SERVER_RESTART',
}

/**
 * How far along the grading pipeline a shell's container is. Setup and build are image
 * layers, so moving to them starts a fresh container from that layer's image.
 */
export enum SandboxStageEnum {
  /** The setup image: the platform image with the setup command run. */
  SETUP = 'SETUP',
  /** The grader image: the grader zip unpacked and the build command run. */
  BUILD = 'BUILD',
  /** The sample and grader laid out in /workspace, the grader not yet run. */
  WORKSPACE = 'WORKSPACE',
  /** The grader has run in the workspace. */
  RUN = 'RUN',
}

/** Which of an isolated session's two containers a terminal opens in. */
export enum ShellContainerEnum {
  GRADER = 'GRADER',
  /** The submission's. It exists from the workspace step on. */
  STUDENT = 'STUDENT',
}

/** The container a terminal's address asks for: the grader's unless it says otherwise. */
export function shellContainerOf(value: string | null): ShellContainerEnum {
  return value === 'STUDENT'
    ? ShellContainerEnum.STUDENT
    : ShellContainerEnum.GRADER;
}

/** A session ends after this long without shell input or actions. */
export const SANDBOX_IDLE_MINUTES = 15;
/** And after this long no matter what. */
export const SANDBOX_MAX_MINUTES = 60;
/** Docker label on every session container, so leftovers can be found and removed. */
export const SANDBOX_SESSION_LABEL = 'stepladder.sandbox-session';
/** Longest one agent command (shell_exec) may run, in seconds. */
export const SANDBOX_EXEC_MAX_SECONDS = 120;
/** Each of an agent command's stdout and stderr is kept up to this much. */
export const SANDBOX_EXEC_OUTPUT_BYTES = 64 * 1024;
/** Longest command text an agent may send. */
export const SANDBOX_EXEC_MAX_COMMAND_CHARS = 16 * 1024;
